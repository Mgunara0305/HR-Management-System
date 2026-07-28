"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  getDisciplineSupabase,
  type DisciplineDatabase,
} from "@/domains/discipline/schema";
import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Disciplinary server actions.
 *
 * The process controls are in SQL, not here
 * (`20260728000054_discipline.sql`): the employee must have been told the
 * allegation before a hearing is held, a hearing marked held needs a recorded
 * notice date, proceeding in someone's absence needs a written justification,
 * a sanction that requires a hearing cannot be imposed without one, the
 * investigator can neither chair nor decide, and an appeal cannot be heard by
 * the person whose decision is appealed. None of that is re-implemented here.
 * These actions record facts, and when the database refuses, its words are
 * what the user reads.
 *
 * Nothing narrative — an allegation, a response, hearing minutes, the reason
 * for a sanction — is copied into the audit log. Audit entries carry
 * identifiers and structural facts only; the case record itself is the place
 * the account of events lives, and it is access-controlled.
 */

type DisciplineClient = SupabaseClient<DisciplineDatabase>;

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", error.message?.replace(/^.*?: /, "") ?? "Not permitted.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That record already exists.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

// Shared field shapes -------------------------------------------------------

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const checkbox = z.preprocess(
  (v) => v === "on" || v === "true" || v === true,
  z.boolean(),
);

/**
 * A `datetime-local` value carries no zone, so the dialogs convert it to a UTC
 * instant in the browser before posting it. What arrives here is a full ISO
 * timestamp.
 */
const isoDateTime = z.iso.datetime({ message: "Enter a valid date and time" });

function optionalText(max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );
}

// Permission helpers ---------------------------------------------------------

/**
 * Hold any one of these permissions for the company, or stop.
 *
 * `requirePermissionInCompany` tests a single key; the disciplinary tables are
 * each open to a set of them, and the sets differ per table. Each key is put
 * to the same database function the row-level policies use, so the answer here
 * and the answer RLS gives are the same answer.
 */
async function requireAnyInCompany(
  companyId: string,
  permissions: readonly PermissionKey[],
): Promise<void> {
  const supabase = await getServerSupabase();
  for (const permission of permissions) {
    const { data } = await supabase.rpc("user_has_permission_in_company", {
      perm: permission,
      target_company: companyId,
    });
    if (data) return;
  }
  throw new AppError(
    "OUTSIDE_APPROVAL_SCOPE",
    "You do not have permission to record this on a disciplinary case in this company.",
  );
}

/** Who may write to `disciplinary_cases`. */
const CASE_WRITERS = [
  PERMISSIONS.DISCIPLINE_MANAGE,
  PERMISSIONS.DISCIPLINE_INVESTIGATE,
] as const;

/** Who may write allegations, investigations, hearings and appeals. */
const RECORD_WRITERS = [
  PERMISSIONS.DISCIPLINE_MANAGE,
  PERMISSIONS.DISCIPLINE_INVESTIGATE,
  PERMISSIONS.DISCIPLINE_DECIDE,
] as const;

/** Who may add investigation evidence. */
const EVIDENCE_WRITERS = [
  PERMISSIONS.DISCIPLINE_INVESTIGATE,
  PERMISSIONS.DISCIPLINE_MANAGE,
] as const;

/** Who may impose a sanction. */
const SANCTION_WRITERS = [
  PERMISSIONS.DISCIPLINE_DECIDE,
  PERMISSIONS.DISCIPLINE_MANAGE,
] as const;

interface CaseScope {
  id: string;
  company_id: string;
  employee_id: string;
  reference: string | null;
  status: string;
  investigator_employee_id: string | null;
  chair_employee_id: string | null;
}

async function loadCase(
  supabase: DisciplineClient,
  caseId: string,
): Promise<CaseScope | null> {
  const { data } = await supabase
    .from("disciplinary_cases")
    .select(
      "id, company_id, employee_id, reference, status, investigator_employee_id, chair_employee_id",
    )
    .eq("id", caseId)
    .maybeSingle();
  return data;
}

function revalidateCase(caseId: string): void {
  revalidatePath(`/relations/discipline/${caseId}`);
  revalidatePath("/relations/discipline");
}

/**
 * Move the case stage on to match what has just been recorded.
 *
 * The row-level policy on `disciplinary_cases` admits only manage and
 * investigate holders, so a chair acting on `discipline.decide` can record a
 * hearing or a sanction without being able to touch the case row itself. That
 * is not a failure of the thing they recorded, so a refusal here is left
 * alone — and the case page describes the stage from the records rather than
 * from this label. The `from` list keeps a closed or withdrawn case from being
 * quietly reopened.
 */
async function advanceCaseStage(
  supabase: DisciplineClient,
  caseId: string,
  from: readonly string[],
  to: string,
): Promise<void> {
  await supabase
    .from("disciplinary_cases")
    .update({ status: to })
    .eq("id", caseId)
    .in("status", from as string[]);
}

// ---------------------------------------------------------------------------
// The case
// ---------------------------------------------------------------------------

const createCaseSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  reference: optionalText(40),
  category: z.enum([
    "conduct",
    "performance",
    "attendance",
    "safety",
    "dishonesty",
    "harassment",
    "substance",
    "other",
  ]),
  severity: z.enum(["minor", "serious", "gross"]),
  summary: z.string().trim().min(10, "Describe what the case is about").max(4000),
  reported_on: z.iso.date({ message: "Enter a valid date" }),
  incident_date: optionalDate,
});

export async function createDisciplinaryCaseAction(
  _prev: ActionResult<{ caseId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ caseId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(createCaseSchema, formDataToObject(formData));
    await requireAnyInCompany(input.company_id, CASE_WRITERS);
    const supabase = await getDisciplineSupabase();

    const caseId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_cases").insert({
      id: caseId,
      company_id: input.company_id,
      employee_id: input.employee_id,
      reference: input.reference,
      category: input.category,
      severity: input.severity,
      summary: input.summary,
      reported_on: input.reported_on,
      incident_date: input.incident_date,
      reported_by: ctx.userId,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That case reference is already in use.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "discipline.case_opened",
      entityType: "disciplinary_cases",
      entityId: caseId,
      companyId: input.company_id,
      newValues: {
        reference: input.reference,
        category: input.category,
        severity: input.severity,
      },
    });
    revalidatePath("/relations/discipline");
    return ok({ caseId });
  } catch (err) {
    return toActionResult(err);
  }
}

const rolesSchema = z.object({
  case_id: uuidSchema,
  investigator_employee_id: optionalUuid,
  chair_employee_id: optionalUuid,
  hr_adviser_employee_id: optionalUuid,
});

/**
 * Assign the people who run the case. The database refuses an investigator who
 * is also the chair, and refuses either role to the employee facing the case.
 */
export async function assignCaseRolesAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(rolesSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, CASE_WRITERS);

    const { error } = await supabase
      .from("disciplinary_cases")
      .update({
        investigator_employee_id: input.investigator_employee_id,
        chair_employee_id: input.chair_employee_id,
        hr_adviser_employee_id: input.hr_adviser_employee_id,
        updated_by: ctx.userId,
      })
      .eq("id", input.case_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.roles_assigned",
      entityType: "disciplinary_cases",
      entityId: input.case_id,
      companyId: record.company_id,
      previousValues: {
        investigator: record.investigator_employee_id,
        chair: record.chair_employee_id,
      },
      newValues: {
        investigator: input.investigator_employee_id,
        chair: input.chair_employee_id,
        hr_adviser: input.hr_adviser_employee_id,
      },
    });
    revalidateCase(input.case_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const stageSchema = z.object({
  case_id: uuidSchema,
  status: z.enum([
    "open",
    "under_investigation",
    "awaiting_hearing",
    "heard",
    "decided",
    "appealed",
    "closed",
    "withdrawn",
  ]),
  note: optionalText(4000),
});

/**
 * Set the case stage by hand, and close or withdraw a case. Closing records
 * what the case came to; withdrawing records why it was not pursued. Neither
 * removes anything already on the record.
 */
export async function setCaseStageAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(stageSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, [PERMISSIONS.DISCIPLINE_MANAGE]);

    const note = input.note?.trim() ?? "";
    if ((input.status === "closed" || input.status === "withdrawn") && note.length < 10) {
      return fail(
        "VALIDATION_ERROR",
        input.status === "closed"
          ? "Record what this case came to before closing it (at least 10 characters)."
          : "Record why this case is being withdrawn (at least 10 characters).",
      );
    }

    const { error } = await supabase
      .from("disciplinary_cases")
      .update({
        status: input.status,
        outcome_summary: input.status === "closed" ? note : undefined,
        withdrawn_reason: input.status === "withdrawn" ? note : undefined,
        closed_at:
          input.status === "closed" || input.status === "withdrawn"
            ? new Date().toISOString()
            : undefined,
        closed_by:
          input.status === "closed" || input.status === "withdrawn"
            ? ctx.userId
            : undefined,
        updated_by: ctx.userId,
      })
      .eq("id", input.case_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.stage_set",
      entityType: "disciplinary_cases",
      entityId: input.case_id,
      companyId: record.company_id,
      previousValues: { status: record.status },
      newValues: { status: input.status },
    });
    revalidateCase(input.case_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Allegations
// ---------------------------------------------------------------------------

const allegationSchema = z.object({
  case_id: uuidSchema,
  allegation: z
    .string()
    .trim()
    .min(10, "Write out the allegation the employee has to answer")
    .max(4000),
  detail: optionalText(8000),
  policy_version_id: optionalUuid,
  policy_clause: optionalText(120),
});

export async function addAllegationAction(
  _prev: ActionResult<{ allegationId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ allegationId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(allegationSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, RECORD_WRITERS);

    const { data: existing } = await supabase
      .from("disciplinary_allegations")
      .select("sort_order")
      .eq("case_id", input.case_id)
      .order("sort_order", { ascending: false })
      .limit(1);
    const sortOrder = (existing?.[0]?.sort_order ?? 0) + 10;

    const allegationId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_allegations").insert({
      id: allegationId,
      case_id: input.case_id,
      allegation: input.allegation,
      detail: input.detail,
      policy_version_id: input.policy_version_id,
      policy_clause: input.policy_clause,
      sort_order: sortOrder,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.allegation_added",
      entityType: "disciplinary_allegations",
      entityId: allegationId,
      companyId: record.company_id,
      newValues: { case_id: input.case_id, reference: record.reference },
    });
    revalidateCase(input.case_id);
    return ok({ allegationId });
  } catch (err) {
    return toActionResult(err);
  }
}

async function loadAllegationScope(
  supabase: DisciplineClient,
  allegationId: string,
): Promise<{ allegation: { id: string; case_id: string }; scope: CaseScope } | null> {
  const { data: allegation } = await supabase
    .from("disciplinary_allegations")
    .select("id, case_id")
    .eq("id", allegationId)
    .maybeSingle();
  if (!allegation) return null;
  const scope = await loadCase(supabase, allegation.case_id);
  if (!scope) return null;
  return { allegation, scope };
}

const notifiedSchema = z.object({
  allegation_id: uuidSchema,
  notified_at: isoDateTime,
  notified_method: z.string().trim().min(2, "Record how it was put to them").max(60),
});

/**
 * Record when, and how, the allegation was put to the employee. A hearing
 * cannot be marked held while any allegation on the case is missing this.
 */
export async function recordAllegationNotifiedAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(notifiedSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const found = await loadAllegationScope(supabase, input.allegation_id);
    if (!found) return fail("NOT_FOUND", "Allegation not found.");
    await requireAnyInCompany(found.scope.company_id, RECORD_WRITERS);

    const { error } = await supabase
      .from("disciplinary_allegations")
      .update({
        notified_at: input.notified_at,
        notified_method: input.notified_method,
      })
      .eq("id", input.allegation_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.allegation_put_to_employee",
      entityType: "disciplinary_allegations",
      entityId: input.allegation_id,
      companyId: found.scope.company_id,
      newValues: {
        case_id: found.scope.id,
        notified_at: input.notified_at,
        method: input.notified_method,
      },
    });
    revalidateCase(found.scope.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const responseSchema = z.object({
  allegation_id: uuidSchema,
  employee_response: z
    .string()
    .trim()
    .min(1, "Record the employee's answer in their own words")
    .max(8000),
  responded_at: isoDateTime,
});

/**
 * Record the employee's answer. Once a finding has been made against the
 * allegation the database freezes the wording and this response, so what they
 * answered cannot be rewritten after the event.
 */
export async function recordAllegationResponseAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(responseSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const found = await loadAllegationScope(supabase, input.allegation_id);
    if (!found) return fail("NOT_FOUND", "Allegation not found.");
    await requireAnyInCompany(found.scope.company_id, RECORD_WRITERS);

    const { error } = await supabase
      .from("disciplinary_allegations")
      .update({
        employee_response: input.employee_response,
        responded_at: input.responded_at,
      })
      .eq("id", input.allegation_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.allegation_answered",
      entityType: "disciplinary_allegations",
      entityId: input.allegation_id,
      companyId: found.scope.company_id,
      newValues: { case_id: found.scope.id, responded_at: input.responded_at },
    });
    revalidateCase(found.scope.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const findingSchema = z.object({
  allegation_id: uuidSchema,
  finding: z.enum(["upheld", "not_upheld", "partially_upheld", "withdrawn"]),
  finding_reason: z
    .string()
    .trim()
    .min(10, "Record the reasoning behind the finding")
    .max(8000),
});

export async function recordAllegationFindingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(findingSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const found = await loadAllegationScope(supabase, input.allegation_id);
    if (!found) return fail("NOT_FOUND", "Allegation not found.");
    await requireAnyInCompany(found.scope.company_id, RECORD_WRITERS);

    const { error } = await supabase
      .from("disciplinary_allegations")
      .update({ finding: input.finding, finding_reason: input.finding_reason })
      .eq("id", input.allegation_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.allegation_determined",
      entityType: "disciplinary_allegations",
      entityId: input.allegation_id,
      companyId: found.scope.company_id,
      newValues: { case_id: found.scope.id, finding: input.finding },
    });
    revalidateCase(found.scope.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Investigation and evidence
// ---------------------------------------------------------------------------

const startInvestigationSchema = z.object({
  case_id: uuidSchema,
  investigator_employee_id: optionalUuid,
  started_on: z.iso.date({ message: "Enter a valid start date" }),
  terms_of_reference: optionalText(8000),
});

export async function startInvestigationAction(
  _prev: ActionResult<{ investigationId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ investigationId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(startInvestigationSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, RECORD_WRITERS);

    const investigationId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_investigations").insert({
      id: investigationId,
      case_id: input.case_id,
      investigator_employee_id:
        input.investigator_employee_id ?? record.investigator_employee_id,
      started_on: input.started_on,
      terms_of_reference: input.terms_of_reference,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await advanceCaseStage(supabase, input.case_id, ["open"], "under_investigation");

    await writeAudit({
      action: "discipline.investigation_started",
      entityType: "disciplinary_investigations",
      entityId: investigationId,
      companyId: record.company_id,
      newValues: { case_id: input.case_id, started_on: input.started_on },
    });
    revalidateCase(input.case_id);
    return ok({ investigationId });
  } catch (err) {
    return toActionResult(err);
  }
}

const completeInvestigationSchema = z.object({
  investigation_id: uuidSchema,
  completed_on: z.iso.date({ message: "Enter a valid completion date" }),
  findings: z.string().trim().min(10, "Record what the investigation found").max(20_000),
  recommendation: z.enum([
    "no_action",
    "informal_action",
    "formal_hearing",
    "further_investigation",
  ]),
});

/**
 * Close the investigation off with its findings and a recommendation. The
 * recommendation is exactly that: whoever chairs the hearing decides the
 * outcome, and the database will not let the investigator be that person.
 */
export async function completeInvestigationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(completeInvestigationSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const { data: investigation } = await supabase
      .from("disciplinary_investigations")
      .select("id, case_id")
      .eq("id", input.investigation_id)
      .maybeSingle();
    if (!investigation) return fail("NOT_FOUND", "Investigation not found.");
    const record = await loadCase(supabase, investigation.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, RECORD_WRITERS);

    const { error } = await supabase
      .from("disciplinary_investigations")
      .update({
        completed_on: input.completed_on,
        findings: input.findings,
        recommendation: input.recommendation,
      })
      .eq("id", input.investigation_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.investigation_completed",
      entityType: "disciplinary_investigations",
      entityId: input.investigation_id,
      companyId: record.company_id,
      newValues: {
        case_id: investigation.case_id,
        completed_on: input.completed_on,
        recommendation: input.recommendation,
      },
    });
    revalidateCase(investigation.case_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const evidenceSchema = z.object({
  investigation_id: uuidSchema,
  evidence_type: z.enum([
    "statement",
    "document",
    "cctv",
    "system_log",
    "physical",
    "photo",
    "other",
  ]),
  title: z.string().trim().min(3, "Give the item a title").max(200),
  detail: optionalText(20_000),
  witness_employee_id: optionalUuid,
  witness_name: optionalText(150),
  collected_on: z.iso.date({ message: "Enter a valid date" }),
  is_confidential: checkbox,
  confidentiality_reason: optionalText(1000),
});

/**
 * Add an item of evidence. Marking it confidential is what keeps a witness
 * statement out of the employee's view of the case — the row-level policy
 * enforces that, so the flag is not decoration.
 *
 * Evidence is immutable once added: it cannot be edited or deleted.
 */
export async function addInvestigationEvidenceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(evidenceSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const { data: investigation } = await supabase
      .from("disciplinary_investigations")
      .select("id, case_id")
      .eq("id", input.investigation_id)
      .maybeSingle();
    if (!investigation) return fail("NOT_FOUND", "Investigation not found.");
    const record = await loadCase(supabase, investigation.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, EVIDENCE_WRITERS);

    if (input.is_confidential && (input.confidentiality_reason ?? "").trim().length < 5) {
      return fail(
        "VALIDATION_ERROR",
        "Withholding an item from the employee has to be explained. Record why.",
      );
    }

    const evidenceId = crypto.randomUUID();
    const { error } = await supabase.from("investigation_evidence").insert({
      id: evidenceId,
      investigation_id: input.investigation_id,
      evidence_type: input.evidence_type,
      title: input.title,
      detail: input.detail,
      witness_employee_id: input.witness_employee_id,
      witness_name: input.witness_name,
      collected_on: input.collected_on,
      is_confidential: input.is_confidential,
      confidentiality_reason: input.is_confidential
        ? input.confidentiality_reason
        : null,
      collected_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.evidence_added",
      entityType: "investigation_evidence",
      entityId: evidenceId,
      companyId: record.company_id,
      newValues: {
        case_id: investigation.case_id,
        evidence_type: input.evidence_type,
        is_confidential: input.is_confidential,
      },
    });
    revalidateCase(investigation.case_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Hearings
// ---------------------------------------------------------------------------

const scheduleHearingSchema = z.object({
  case_id: uuidSchema,
  scheduled_for: isoDateTime,
  location: optionalText(200),
  chair_employee_id: optionalUuid,
  hr_present_employee_id: optionalUuid,
  companion_offered: checkbox,
});

export async function scheduleHearingAction(
  _prev: ActionResult<{ hearingId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ hearingId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(scheduleHearingSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, RECORD_WRITERS);

    const { data: existing } = await supabase
      .from("disciplinary_hearings")
      .select("hearing_number")
      .eq("case_id", input.case_id)
      .order("hearing_number", { ascending: false })
      .limit(1);
    const hearingNumber = (existing?.[0]?.hearing_number ?? 0) + 1;

    const hearingId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_hearings").insert({
      id: hearingId,
      case_id: input.case_id,
      hearing_number: hearingNumber,
      scheduled_for: input.scheduled_for,
      location: input.location,
      chair_employee_id: input.chair_employee_id ?? record.chair_employee_id,
      hr_present_employee_id: input.hr_present_employee_id,
      companion_offered: input.companion_offered,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await advanceCaseStage(
      supabase,
      input.case_id,
      ["open", "under_investigation"],
      "awaiting_hearing",
    );

    await writeAudit({
      action: "discipline.hearing_scheduled",
      entityType: "disciplinary_hearings",
      entityId: hearingId,
      companyId: record.company_id,
      newValues: {
        case_id: input.case_id,
        hearing_number: hearingNumber,
        scheduled_for: input.scheduled_for,
      },
    });
    revalidateCase(input.case_id);
    return ok({ hearingId });
  } catch (err) {
    return toActionResult(err);
  }
}

async function loadHearingScope(
  supabase: DisciplineClient,
  hearingId: string,
): Promise<{
  hearing: { id: string; case_id: string; hearing_number: number; status: string };
  scope: CaseScope;
} | null> {
  const { data: hearing } = await supabase
    .from("disciplinary_hearings")
    .select("id, case_id, hearing_number, status")
    .eq("id", hearingId)
    .maybeSingle();
  if (!hearing) return null;
  const scope = await loadCase(supabase, hearing.case_id);
  if (!scope) return null;
  return { hearing, scope };
}

const noticeSchema = z.object({
  hearing_id: uuidSchema,
  employee_notified_at: isoDateTime,
  companion_offered: checkbox,
  companion_name: optionalText(150),
});

/**
 * Record that notice of the hearing was given. Without this the database will
 * not let the hearing be marked held.
 */
export async function recordHearingNoticeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(noticeSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const found = await loadHearingScope(supabase, input.hearing_id);
    if (!found) return fail("NOT_FOUND", "Hearing not found.");
    await requireAnyInCompany(found.scope.company_id, RECORD_WRITERS);

    const { error } = await supabase
      .from("disciplinary_hearings")
      .update({
        employee_notified_at: input.employee_notified_at,
        companion_offered: input.companion_offered,
        companion_name: input.companion_name,
      })
      .eq("id", input.hearing_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "discipline.hearing_notice_given",
      entityType: "disciplinary_hearings",
      entityId: input.hearing_id,
      companyId: found.scope.company_id,
      newValues: {
        case_id: found.scope.id,
        employee_notified_at: input.employee_notified_at,
      },
    });
    revalidateCase(found.scope.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const hearingOutcomeSchema = z.object({
  hearing_id: uuidSchema,
  outcome: z.enum(["held", "adjourned"]),
  employee_attended: checkbox,
  non_attendance_reason: optionalText(2000),
  proceeded_in_absence: checkbox,
  absence_justification: optionalText(4000),
  companion_name: optionalText(150),
  minutes: optionalText(50_000),
  adjourned_reason: optionalText(2000),
});

/**
 * Close a hearing off as held, or adjourn it.
 *
 * Everything that makes a hearing fair is checked in the database when the
 * status becomes `held`: every allegation put to the employee, a recorded
 * notice date, and — if they did not attend — either an adjournment or a
 * written justification for going ahead without them. Those refusals are
 * passed back untouched. Once held, the minutes are fixed.
 */
export async function recordHearingOutcomeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(hearingOutcomeSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const found = await loadHearingScope(supabase, input.hearing_id);
    if (!found) return fail("NOT_FOUND", "Hearing not found.");
    await requireAnyInCompany(found.scope.company_id, RECORD_WRITERS);

    if (input.outcome === "adjourned") {
      if ((input.adjourned_reason ?? "").trim().length < 5) {
        return fail("VALIDATION_ERROR", "Record why the hearing was adjourned.");
      }
      const { error } = await supabase
        .from("disciplinary_hearings")
        .update({
          status: "adjourned",
          adjourned_reason: input.adjourned_reason,
          employee_attended: input.employee_attended,
          non_attendance_reason: input.non_attendance_reason,
        })
        .eq("id", input.hearing_id);
      if (error) return sqlFail(error);

      await writeAudit({
        action: "discipline.hearing_adjourned",
        entityType: "disciplinary_hearings",
        entityId: input.hearing_id,
        companyId: found.scope.company_id,
        newValues: {
          case_id: found.scope.id,
          hearing_number: found.hearing.hearing_number,
        },
      });
      revalidateCase(found.scope.id);
      return ok(undefined);
    }

    const { error } = await supabase
      .from("disciplinary_hearings")
      .update({
        status: "held",
        employee_attended: input.employee_attended,
        non_attendance_reason: input.employee_attended
          ? null
          : input.non_attendance_reason,
        proceeded_in_absence: input.employee_attended
          ? false
          : input.proceeded_in_absence,
        absence_justification: input.employee_attended
          ? null
          : input.absence_justification,
        companion_name: input.companion_name,
        minutes: input.minutes,
      })
      .eq("id", input.hearing_id);
    if (error) return sqlFail(error);

    await advanceCaseStage(
      supabase,
      found.scope.id,
      ["open", "under_investigation", "awaiting_hearing"],
      "heard",
    );

    await writeAudit({
      action: "discipline.hearing_held",
      entityType: "disciplinary_hearings",
      entityId: input.hearing_id,
      companyId: found.scope.company_id,
      newValues: {
        case_id: found.scope.id,
        hearing_number: found.hearing.hearing_number,
        employee_attended: input.employee_attended,
        proceeded_in_absence: input.employee_attended
          ? false
          : input.proceeded_in_absence,
      },
    });
    revalidateCase(found.scope.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Sanctions
// ---------------------------------------------------------------------------

const sanctionSchema = z.object({
  case_id: uuidSchema,
  sanction_type_id: uuidSchema,
  hearing_id: optionalUuid,
  decided_by_employee_id: optionalUuid,
  issued_on: z.iso.date({ message: "Enter a valid date" }),
  effective_from: z.iso.date({ message: "Enter a valid date" }),
  expires_on: optionalDate,
  reason: z.string().trim().min(10, "Record the reason for the sanction").max(8000),
});

/**
 * Impose a sanction.
 *
 * The database refuses a sanction whose type requires a hearing when no
 * hearing on the case has been held, and refuses one recorded as decided by
 * the person who investigated. If no expiry is given, the sanction type's own
 * validity period sets one — and once that date passes the warning stops
 * counting towards escalation.
 */
export async function imposeSanctionAction(
  _prev: ActionResult<{ sanctionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ sanctionId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(sanctionSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, SANCTION_WRITERS);

    const { data: sanctionType } = await supabase
      .from("sanction_types")
      .select("id, code, name")
      .eq("id", input.sanction_type_id)
      .maybeSingle();
    if (!sanctionType) return fail("NOT_FOUND", "Sanction type not found.");

    const sanctionId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_sanctions").insert({
      id: sanctionId,
      company_id: record.company_id,
      case_id: input.case_id,
      employee_id: record.employee_id,
      sanction_type_id: input.sanction_type_id,
      hearing_id: input.hearing_id,
      issued_on: input.issued_on,
      effective_from: input.effective_from,
      expires_on: input.expires_on,
      reason: input.reason,
      decided_by_employee_id:
        input.decided_by_employee_id ?? record.chair_employee_id,
      decided_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await advanceCaseStage(
      supabase,
      input.case_id,
      ["open", "under_investigation", "awaiting_hearing", "heard"],
      "decided",
    );

    await writeAudit({
      action: "discipline.sanction_imposed",
      entityType: "disciplinary_sanctions",
      entityId: sanctionId,
      companyId: record.company_id,
      newValues: {
        case_id: input.case_id,
        sanction_type: sanctionType.code,
        issued_on: input.issued_on,
        expires_on: input.expires_on,
      },
    });
    revalidateCase(input.case_id);
    return ok({ sanctionId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Appeals
// ---------------------------------------------------------------------------

const appealSchema = z.object({
  case_id: uuidSchema,
  sanction_id: optionalUuid,
  lodged_on: z.iso.date({ message: "Enter a valid date" }),
  grounds: z
    .string()
    .trim()
    .min(10, "Record the grounds of the appeal in the employee's own terms")
    .max(8000),
  chair_employee_id: optionalUuid,
});

/**
 * Lodge an appeal on the employee's behalf. Naming a chair here is checked
 * straight away: the database refuses a chair who is the employee themselves,
 * or the person who made the decision being appealed.
 */
export async function lodgeAppealAction(
  _prev: ActionResult<{ appealId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ appealId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(appealSchema, formDataToObject(formData));
    const supabase = await getDisciplineSupabase();

    const record = await loadCase(supabase, input.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    await requireAnyInCompany(record.company_id, RECORD_WRITERS);

    const appealId = crypto.randomUUID();
    const { error } = await supabase.from("disciplinary_appeals").insert({
      id: appealId,
      case_id: input.case_id,
      sanction_id: input.sanction_id,
      lodged_on: input.lodged_on,
      grounds: input.grounds,
      chair_employee_id: input.chair_employee_id,
      lodged_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await advanceCaseStage(
      supabase,
      input.case_id,
      ["heard", "decided"],
      "appealed",
    );

    await writeAudit({
      action: "discipline.appeal_lodged",
      entityType: "disciplinary_appeals",
      entityId: appealId,
      companyId: record.company_id,
      newValues: {
        case_id: input.case_id,
        sanction_id: input.sanction_id,
        lodged_on: input.lodged_on,
      },
    });
    revalidateCase(input.case_id);
    return ok({ appealId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Decide an appeal.
 *
 * `discipline.appeal` is a separate permission from `discipline.manage` on
 * purpose, and the database checks that one: an appeal is meant to be heard
 * above the office that imposed the sanction, so a company HR manager who can
 * run the case cannot also decide the appeal against its outcome. The database
 * additionally refuses whoever made the decision under appeal, whatever
 * permissions they hold, requires reasoning of at least ten characters, and
 * when the appeal is upheld sets the sanction aside as superseded rather than
 * deleting it — the record of what happened stays.
 */
export async function decideAppealAction(
  appealId: string,
  outcome: "upheld" | "partially_upheld" | "dismissed",
  reason: string,
): Promise<ActionResult<{ outcome: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, appealId);
    const supabase = await getDisciplineSupabase();

    const { data: appeal } = await supabase
      .from("disciplinary_appeals")
      .select("id, case_id, sanction_id")
      .eq("id", appealId)
      .maybeSingle();
    if (!appeal) return fail("NOT_FOUND", "Appeal not found.");
    const record = await loadCase(supabase, appeal.case_id);
    if (!record) return fail("NOT_FOUND", "Case not found.");
    // The function itself checks discipline.appeal; the same check is made
    // here so the UI never offers a control the database will refuse.
    await requireAnyInCompany(record.company_id, [PERMISSIONS.DISCIPLINE_APPEAL]);

    const { data, error } = await supabase.rpc("decide_disciplinary_appeal", {
      p_appeal: appealId,
      p_outcome: outcome,
      p_reason: reason,
    });
    if (error) return sqlFail(error);

    // The function writes its own audit entry with the reasoning; this one
    // records the request that reached it, without the narrative.
    await writeAudit({
      action: "discipline.appeal_decided",
      entityType: "disciplinary_appeals",
      entityId: appealId,
      companyId: record.company_id,
      newValues: {
        case_id: appeal.case_id,
        sanction_id: appeal.sanction_id,
        outcome,
      },
    });
    revalidateCase(appeal.case_id);
    return ok({ outcome: data ?? outcome });
  } catch (err) {
    return toActionResult(err);
  }
}
