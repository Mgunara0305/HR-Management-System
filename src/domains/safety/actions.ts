"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import type { PermissionKey } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Health and safety writes (HSE-001).
 *
 * Two rules shape this file and are worth stating before the code.
 *
 * **Reporting must cost nothing.** `reportIncidentAction` accepts an anonymous
 * report, and on that path nothing about the reporter is written: no
 * `reported_by_employee_id`, no `created_by`, and no audit entry — an audit row
 * names the acting user, which is exactly what an anonymous report must not
 * do. The database refuses an anonymous report that carries a reporter anyway,
 * so this is belt and braces.
 *
 * **Injury detail is medical data.** It goes to `hse_injuries`, behind
 * `employees.read_medical`, and never onto the incident. The audit entry for an
 * injury records the field names that changed, never the diagnosis — the same
 * treatment bank details get elsewhere in the system.
 *
 * Nothing here re-derives what the database owns: PPE replacement dates come
 * from the PPE type via a trigger, incident and inspection references come from
 * the numbering sequence, and an incident with outstanding corrective actions
 * is refused closure by `app.guard_incident_closure` rather than by a count
 * taken here, where it would race.
 */

const SAFETY_PATH = "/safety";
const INSPECTIONS_PATH = "/safety/inspections";
const PPE_PATH = "/safety/ppe";
const MY_SAFETY_PATH = "/my/safety";

function incidentPath(incidentId: string): string {
  return `/safety/incidents/${incidentId}`;
}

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

/** Non-throwing company permission test, asked of the database. */
async function holdsInCompany(
  permission: PermissionKey,
  companyId: string,
): Promise<boolean> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("user_has_permission_in_company", {
    perm: permission,
    target_company: companyId,
  });
  return data === true;
}

/**
 * Several tables accept a write from more than one permission — RLS on
 * `ppe_issues`, for example, admits `safety.manage` or `safety.investigate`.
 * Mirroring that here keeps the action layer and the database in step.
 */
async function requireAnyInCompany(
  permissions: readonly PermissionKey[],
  companyId: string,
): Promise<void> {
  for (const permission of permissions) {
    if (await holdsInCompany(permission, companyId)) return;
  }
  throw new AppError(
    "OUTSIDE_APPROVAL_SCOPE",
    "You do not have permission for this company.",
  );
}

/** The caller's own employee record, when their account is linked to one. */
async function currentEmployeeId(): Promise<string | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("current_employee_id");
  return (data as string | null) ?? null;
}

// Field helpers --------------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

/** Trimmed free text that becomes null when the field is left empty. */
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Keep this to ${max} characters or fewer.`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null));
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || DATE_PATTERN.test(value), {
    message: "Enter a valid date.",
  });

const requiredDate = z
  .string()
  .trim()
  .refine((value) => DATE_PATTERN.test(value), { message: "Enter a valid date." });

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || uuidSchema.safeParse(value).success, {
    message: "Invalid identifier",
  });

/** An instant the browser has already converted out of wall-clock time. */
const instant = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), {
    message: "Enter a valid date and time.",
  });

function optionalNumber(min: number, max: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? Number(value) : null))
    .refine((value) => value === null || (Number.isFinite(value) && value >= min && value <= max), {
      message: `Enter a number between ${min} and ${max}.`,
    });
}

const INCIDENT_TYPES = [
  "injury",
  "illness",
  "near_miss",
  "property_damage",
  "environmental",
  "dangerous_occurrence",
  "security",
  "other",
] as const;

const SEVERITIES = ["near_miss", "minor", "moderate", "serious", "major", "fatal"] as const;

const CONTROL_LEVELS = [
  "elimination",
  "substitution",
  "engineering",
  "administrative",
  "ppe",
] as const;

const ACTION_TYPES = ["immediate", "corrective", "preventive", "improvement"] as const;
const PRIORITIES = ["low", "medium", "high", "critical"] as const;
const RISK_RATINGS = ["low", "medium", "high", "critical"] as const;

// ---------------------------------------------------------------------------
// Reporting an incident or a near miss
// ---------------------------------------------------------------------------

const reportIncidentSchema = z.object({
  company_id: uuidSchema,
  incident_type: z.enum(INCIDENT_TYPES),
  severity: z.enum(SEVERITIES),
  occurred_at: instant,
  location_detail: z
    .string()
    .trim()
    .min(3, "Say where it happened, even roughly.")
    .max(300),
  description: z
    .string()
    .trim()
    .min(10, "A sentence or two about what happened is enough.")
    .max(4000),
  immediate_action: optionalText(2000),
  work_stopped: checkbox,
  report_anonymously: checkbox,
});

/** What the reporting form gets back. Not exported: this is a "use server" module. */
type ReportedIncident = {
  incidentId: string;
  reference: string | null;
  anonymous: boolean;
};

/**
 * Report an incident or a near miss.
 *
 * A near miss is a warning that cost nothing, so this is the shortest write in
 * the system and the only one that can be made without leaving a name. When
 * `report_anonymously` is set, no reporter, no creator and no audit entry are
 * recorded — an audit row would name the caller and undo the point of the
 * option.
 */
export async function reportIncidentAction(
  _prev: ActionResult<ReportedIncident> | undefined,
  formData: FormData,
): Promise<ActionResult<ReportedIncident>> {
  try {
    const input = parseOrThrow(reportIncidentSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.SAFETY_REPORT, input.company_id);

    const supabase = await getServerSupabase();

    // The reference comes from the company's numbering sequence, so two people
    // reporting at the same moment cannot collide on it.
    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: input.company_id,
      p_entity: "hse_incident",
    });
    const reference = allocated ? `INC-${allocated}` : null;

    const anonymous = input.report_anonymously;
    const reporterEmployeeId = anonymous ? null : await currentEmployeeId();
    const ctx = anonymous ? null : await getAccessContext();

    const incidentId = crypto.randomUUID();
    const { error } = await supabase.from("hse_incidents").insert({
      id: incidentId,
      company_id: input.company_id,
      reference,
      incident_type: input.incident_type,
      // A near miss is a near miss however it is graded elsewhere.
      severity: input.incident_type === "near_miss" ? "near_miss" : input.severity,
      occurred_at: new Date(input.occurred_at).toISOString(),
      is_anonymous_report: anonymous,
      reported_by_employee_id: reporterEmployeeId,
      created_by: ctx?.userId ?? null,
      location_detail: input.location_detail,
      description: input.description,
      immediate_action: input.immediate_action,
      work_stopped: input.work_stopped,
      status: "reported",
    });
    if (error) return sqlFail(error);

    if (!anonymous) {
      await writeAudit({
        action: "safety.incident_reported",
        entityType: "hse_incidents",
        entityId: incidentId,
        companyId: input.company_id,
        newValues: {
          reference,
          incident_type: input.incident_type,
          severity: input.incident_type === "near_miss" ? "near_miss" : input.severity,
        },
      });
    }

    revalidatePath(SAFETY_PATH);
    return ok({ incidentId, reference, anonymous });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// People involved
// ---------------------------------------------------------------------------

const addPersonSchema = z
  .object({
    incident_id: uuidSchema,
    employee_id: optionalUuid,
    person_name: optionalText(150),
    involvement: z.enum(["injured", "involved", "witness", "first_aider", "reporter", "other"]),
    contractor_company: optionalText(150),
  })
  .refine((value) => value.employee_id !== null || value.person_name !== null, {
    message: "Choose an employee or give the person's name.",
    path: ["person_name"],
  });

/**
 * Record that someone was involved. This is the fact of involvement and
 * nothing more: what happened to them medically belongs in `hse_injuries`,
 * which most of the safety team cannot read.
 */
export async function addIncidentPersonAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(addPersonSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: incident } = await supabase
      .from("hse_incidents")
      .select("id, company_id")
      .eq("id", input.incident_id)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(PERMISSIONS.SAFETY_INVESTIGATE, incident.company_id);

    const { error } = await supabase.from("hse_incident_people").insert({
      incident_id: input.incident_id,
      employee_id: input.employee_id,
      person_name: input.employee_id ? null : input.person_name,
      involvement: input.involvement,
      is_employee: input.employee_id !== null,
      contractor_company: input.contractor_company,
    });
    if (error) return sqlFail(error);

    // The headline count on the incident follows the list rather than being
    // typed in twice.
    const { count } = await supabase
      .from("hse_incident_people")
      .select("id", { count: "exact", head: true })
      .eq("incident_id", input.incident_id);
    if (typeof count === "number") {
      const { error: countError } = await supabase
        .from("hse_incidents")
        .update({ people_involved_count: count })
        .eq("id", input.incident_id);
      if (countError) return sqlFail(countError);
    }

    await writeAudit({
      action: "safety.incident_person_added",
      entityType: "hse_incident_people",
      entityId: input.incident_id,
      companyId: incident.company_id,
      newValues: { involvement: input.involvement, is_employee: input.employee_id !== null },
    });

    revalidatePath(incidentPath(input.incident_id));
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Injuries — medical data
// ---------------------------------------------------------------------------

const injurySchema = z
  .object({
    incident_id: uuidSchema,
    employee_id: optionalUuid,
    person_name: optionalText(150),
    injury_type: z.enum([
      "cut",
      "bruise",
      "burn",
      "fracture",
      "sprain",
      "crush",
      "eye",
      "inhalation",
      "poisoning",
      "electric_shock",
      "psychological",
      "other",
    ]),
    body_part: optionalText(150),
    description: optionalText(2000),
    treatment: z.enum(["none", "first_aid", "clinic", "hospital", "admitted", "fatality"]),
    treated_by: optionalText(150),
    hospital_name: optionalText(150),
    days_lost: optionalNumber(0, 3650),
    restricted_duties: checkbox,
    expected_return_date: optionalDate,
  })
  .refine((value) => value.employee_id !== null || value.person_name !== null, {
    message: "Choose an employee or give the person's name.",
    path: ["person_name"],
  });

/**
 * Record an injury. Gated on `employees.read_medical`, which is also what RLS
 * requires, so the safety officer who can see the incident cannot see or write
 * this. The audit entry names the fields, not the injury.
 */
export async function recordInjuryAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(injurySchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: incident } = await supabase
      .from("hse_incidents")
      .select("id, company_id")
      .eq("id", input.incident_id)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_READ_MEDICAL,
      incident.company_id,
    );

    const ctx = await getAccessContext();
    const { error } = await supabase.from("hse_injuries").insert({
      company_id: incident.company_id,
      incident_id: input.incident_id,
      employee_id: input.employee_id,
      person_name: input.employee_id ? null : input.person_name,
      injury_type: input.injury_type,
      body_part: input.body_part,
      description: input.description,
      treatment: input.treatment,
      treated_by: input.treated_by,
      hospital_name: input.hospital_name,
      days_lost: input.days_lost ?? 0,
      restricted_duties: input.restricted_duties,
      expected_return_date: input.expected_return_date,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // Field names only — the diagnosis never enters the audit payload.
    await writeAudit({
      action: "safety.injury_recorded",
      entityType: "hse_injuries",
      entityId: input.incident_id,
      companyId: incident.company_id,
      newValues: { fields: ["injury_type", "body_part", "treatment", "days_lost"] },
    });

    revalidatePath(incidentPath(input.incident_id));
    revalidatePath(SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Investigation
// ---------------------------------------------------------------------------

/**
 * Open an investigation and move the incident on. The investigator defaults to
 * the caller when their account is linked to an employee record.
 */
export async function startInvestigationAction(
  incidentId: string,
): Promise<ActionResult<{ investigationId: string }>> {
  try {
    parseOrThrow(uuidSchema, incidentId);
    const supabase = await getServerSupabase();

    const { data: incident } = await supabase
      .from("hse_incidents")
      .select("id, company_id, status")
      .eq("id", incidentId)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(PERMISSIONS.SAFETY_INVESTIGATE, incident.company_id);

    const { data: existing } = await supabase
      .from("hse_investigations")
      .select("id")
      .eq("incident_id", incidentId)
      .maybeSingle();
    if (existing) return ok({ investigationId: existing.id });

    const ctx = await getAccessContext();
    const investigationId = crypto.randomUUID();
    const { error } = await supabase.from("hse_investigations").insert({
      id: investigationId,
      incident_id: incidentId,
      investigator_employee_id: await currentEmployeeId(),
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    if (incident.status === "reported" || incident.status === "reopened") {
      const { error: statusError } = await supabase
        .from("hse_incidents")
        .update({ status: "under_investigation", updated_by: ctx.userId })
        .eq("id", incidentId);
      if (statusError) return sqlFail(statusError);
    }

    await writeAudit({
      action: "safety.investigation_started",
      entityType: "hse_investigations",
      entityId: investigationId,
      companyId: incident.company_id,
      newValues: { incident_id: incidentId },
    });

    revalidatePath(incidentPath(incidentId));
    revalidatePath(SAFETY_PATH);
    return ok({ investigationId });
  } catch (err) {
    return toActionResult(err);
  }
}

const investigationSchema = z.object({
  investigation_id: uuidSchema,
  method: optionalText(200),
  immediate_cause: optionalText(2000),
  root_cause: optionalText(2000),
  contributing_factors: optionalText(2000),
  system_failures: optionalText(2000),
  findings: optionalText(4000),
  completed_on: optionalDate,
});

/**
 * Save the analysis. `system_failures` is the field that earns its place:
 * "the operator was careless" is where an investigation stops too early, and
 * the record is designed to ask what the system allowed instead.
 *
 * Completing the investigation moves the incident to `actions_open` when
 * corrective actions are outstanding, because that is what is true.
 */
export async function saveInvestigationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(investigationSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: investigation } = await supabase
      .from("hse_investigations")
      .select("id, incident_id, completed_on")
      .eq("id", input.investigation_id)
      .maybeSingle();
    if (!investigation) return fail("NOT_FOUND", "Investigation not found.");

    const { data: incident } = await supabase
      .from("hse_incidents")
      .select("id, company_id, status")
      .eq("id", investigation.incident_id)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(PERMISSIONS.SAFETY_INVESTIGATE, incident.company_id);

    const { error } = await supabase
      .from("hse_investigations")
      .update({
        method: input.method,
        immediate_cause: input.immediate_cause,
        root_cause: input.root_cause,
        contributing_factors: input.contributing_factors,
        system_failures: input.system_failures,
        findings: input.findings,
        completed_on: input.completed_on,
      })
      .eq("id", input.investigation_id);
    if (error) return sqlFail(error);

    if (input.completed_on && incident.status !== "closed") {
      const { count } = await supabase
        .from("hse_actions")
        .select("id", { count: "exact", head: true })
        .eq("incident_id", incident.id)
        .in("status", ["open", "in_progress", "overdue"]);
      if ((count ?? 0) > 0 && incident.status !== "actions_open") {
        const ctx = await getAccessContext();
        const { error: statusError } = await supabase
          .from("hse_incidents")
          .update({ status: "actions_open", updated_by: ctx.userId })
          .eq("id", incident.id);
        if (statusError) return sqlFail(statusError);
      }
    }

    await writeAudit({
      action: input.completed_on
        ? "safety.investigation_completed"
        : "safety.investigation_updated",
      entityType: "hse_investigations",
      entityId: input.investigation_id,
      companyId: incident.company_id,
      newValues: { completed_on: input.completed_on },
    });

    revalidatePath(incidentPath(incident.id));
    revalidatePath(SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Corrective actions
// ---------------------------------------------------------------------------

const correctiveActionSchema = z
  .object({
    company_id: uuidSchema,
    incident_id: optionalUuid,
    inspection_id: optionalUuid,
    finding_id: optionalUuid,
    action: z
      .string()
      .trim()
      .min(10, "Describe the action in enough detail for someone else to do it.")
      .max(1000),
    action_type: z.enum(ACTION_TYPES),
    control_level: z.enum(CONTROL_LEVELS),
    owner_employee_id: optionalUuid,
    due_date: optionalDate,
    priority: z.enum(PRIORITIES),
  })
  .refine((value) => value.incident_id !== null || value.inspection_id !== null, {
    message: "An action belongs to an incident or to an inspection.",
    path: ["action"],
  });

/**
 * Raise a corrective action, from an incident or from an inspection finding.
 *
 * `control_level` is required rather than optional: recording that the fix is
 * "tell people to be careful" is the useful part of the field, and leaving it
 * blank hides the weakest answers among the strongest.
 *
 * RLS admits a write from `safety.investigate`, or from anyone raising an
 * action they will own themselves — an inspector without `safety.investigate`
 * can raise their own follow-up but cannot assign work to someone else. That
 * is said plainly here rather than being discovered as an empty result.
 */
export async function createCorrectiveActionAction(
  _prev: ActionResult<{ actionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ actionId: string }>> {
  try {
    const input = parseOrThrow(correctiveActionSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();
    const ctx = await getAccessContext();

    const canInvestigate = await holdsInCompany(
      PERMISSIONS.SAFETY_INVESTIGATE,
      input.company_id,
    );
    if (!canInvestigate) {
      const canInspect = await holdsInCompany(PERMISSIONS.SAFETY_INSPECT, input.company_id);
      const ownEmployeeId = await currentEmployeeId();
      if (!canInspect) {
        return fail(
          "OUTSIDE_APPROVAL_SCOPE",
          "You do not have permission to raise corrective actions for this company.",
        );
      }
      if (!ownEmployeeId || input.owner_employee_id !== ownEmployeeId) {
        return fail(
          "FORBIDDEN",
          "Assigning a corrective action to someone else needs safety.investigate. You can raise it with yourself as the owner.",
        );
      }
    }

    const actionId = crypto.randomUUID();
    const { error } = await supabase.from("hse_actions").insert({
      id: actionId,
      company_id: input.company_id,
      incident_id: input.incident_id,
      inspection_id: input.inspection_id,
      action: input.action,
      action_type: input.action_type,
      control_level: input.control_level,
      owner_employee_id: input.owner_employee_id,
      due_date: input.due_date,
      priority: input.priority,
      status: "open",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // A finding that has produced an action points at it, so the inspection
    // sheet shows what was done rather than only what was seen.
    if (input.finding_id) {
      const { error: linkError } = await supabase
        .from("hse_inspection_findings")
        .update({ action_id: actionId })
        .eq("id", input.finding_id);
      if (linkError) return sqlFail(linkError);
    }

    if (input.incident_id) {
      const { data: incident } = await supabase
        .from("hse_incidents")
        .select("status")
        .eq("id", input.incident_id)
        .maybeSingle();
      if (incident && incident.status !== "closed" && incident.status !== "actions_open") {
        const { error: statusError } = await supabase
          .from("hse_incidents")
          .update({ status: "actions_open", updated_by: ctx.userId })
          .eq("id", input.incident_id);
        if (statusError) return sqlFail(statusError);
      }
    }

    await writeAudit({
      action: "safety.corrective_action_raised",
      entityType: "hse_actions",
      entityId: actionId,
      companyId: input.company_id,
      newValues: {
        control_level: input.control_level,
        priority: input.priority,
        due_date: input.due_date,
      },
    });

    revalidatePath(SAFETY_PATH);
    if (input.incident_id) revalidatePath(incidentPath(input.incident_id));
    if (input.inspection_id) revalidatePath(INSPECTIONS_PATH);
    return ok({ actionId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Mark a corrective action done. The owner may do this for their own action —
 * that is what RLS allows and what makes the list usable — and the note says
 * what was actually done, which is what verification is checked against.
 */
export async function completeCorrectiveActionAction(
  actionId: string,
  note: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, actionId);
    const trimmed = note.trim();
    if (trimmed.length < 5) {
      return fail("VALIDATION_ERROR", "Say briefly what was done.");
    }

    const supabase = await getServerSupabase();
    const { data: action } = await supabase
      .from("hse_actions")
      .select("id, company_id, incident_id, inspection_id, owner_employee_id, status")
      .eq("id", actionId)
      .maybeSingle();
    if (!action) return fail("NOT_FOUND", "Corrective action not found.");
    if (action.status === "completed") {
      return fail("CONFLICT", "This action is already recorded as completed.");
    }

    const canInvestigate = await holdsInCompany(
      PERMISSIONS.SAFETY_INVESTIGATE,
      action.company_id,
    );
    if (!canInvestigate) {
      const ownEmployeeId = await currentEmployeeId();
      if (!ownEmployeeId || ownEmployeeId !== action.owner_employee_id) {
        return fail(
          "FORBIDDEN",
          "Only the action's owner or a safety investigator can complete it.",
        );
      }
    }

    const ctx = await getAccessContext();
    const { error } = await supabase
      .from("hse_actions")
      .update({
        status: "completed",
        completed_on: new Date().toISOString().slice(0, 10),
        completed_by: ctx.userId,
        completion_note: trimmed,
      })
      .eq("id", actionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.corrective_action_completed",
      entityType: "hse_actions",
      entityId: actionId,
      companyId: action.company_id,
      reason: trimmed,
    });

    revalidatePath(SAFETY_PATH);
    if (action.incident_id) revalidatePath(incidentPath(action.incident_id));
    if (action.inspection_id) revalidatePath(INSPECTIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Verify that a completed action actually worked.
 *
 * Deliberately narrower than RLS: the database would let the owner update
 * their own action's verification fields, but an action verified by the person
 * who did it is not verified. This requires `safety.investigate` and records
 * the verifier.
 */
export async function verifyCorrectiveActionAction(
  actionId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, actionId);
    const supabase = await getServerSupabase();

    const { data: action } = await supabase
      .from("hse_actions")
      .select("id, company_id, incident_id, inspection_id, status, owner_employee_id")
      .eq("id", actionId)
      .maybeSingle();
    if (!action) return fail("NOT_FOUND", "Corrective action not found.");
    await requirePermissionInCompany(PERMISSIONS.SAFETY_INVESTIGATE, action.company_id);

    if (action.status !== "completed") {
      return fail("CONFLICT", "Only a completed action can be verified.");
    }

    const verifierEmployeeId = await currentEmployeeId();
    if (verifierEmployeeId && verifierEmployeeId === action.owner_employee_id) {
      return fail(
        "FORBIDDEN",
        "An action cannot be verified by the person who owned it. Ask someone else to check it.",
      );
    }

    const { error } = await supabase
      .from("hse_actions")
      .update({
        verified_by_employee_id: verifierEmployeeId,
        verified_on: new Date().toISOString().slice(0, 10),
      })
      .eq("id", actionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.corrective_action_verified",
      entityType: "hse_actions",
      entityId: actionId,
      companyId: action.company_id,
    });

    revalidatePath(SAFETY_PATH);
    if (action.incident_id) revalidatePath(incidentPath(action.incident_id));
    if (action.inspection_id) revalidatePath(INSPECTIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Closing an incident
// ---------------------------------------------------------------------------

/**
 * Close an incident.
 *
 * `app.guard_incident_closure` refuses this while any corrective action is
 * open, in progress or overdue, and says how many. That message is passed back
 * untouched — re-counting here would race with whoever is completing the last
 * action.
 */
export async function closeIncidentAction(incidentId: string): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, incidentId);
    const supabase = await getServerSupabase();

    const { data: incident } = await supabase
      .from("hse_incidents")
      .select("id, company_id, reference, status")
      .eq("id", incidentId)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(PERMISSIONS.SAFETY_INVESTIGATE, incident.company_id);
    if (incident.status === "closed") {
      return fail("CONFLICT", "This incident is already closed.");
    }

    const ctx = await getAccessContext();
    const { error } = await supabase
      .from("hse_incidents")
      .update({ status: "closed", updated_by: ctx.userId })
      .eq("id", incidentId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.incident_closed",
      entityType: "hse_incidents",
      entityId: incidentId,
      companyId: incident.company_id,
      previousValues: { status: incident.status },
      newValues: { status: "closed", reference: incident.reference },
    });

    revalidatePath(incidentPath(incidentId));
    revalidatePath(SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// PPE
// ---------------------------------------------------------------------------

const issuePpeSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  ppe_type_id: uuidSchema,
  issued_on: optionalDate,
  quantity: optionalNumber(1, 1000),
  size: optionalText(30),
  serial_number: optionalText(60),
  fit_tested_on: optionalDate,
  note: optionalText(500),
});

/**
 * Issue PPE. The replacement date is left to the database: a trigger sets it
 * from the PPE type's replacement interval, so the rule lives in one place and
 * changing the interval does not need a code change.
 */
export async function issuePpeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(issuePpeSchema, formDataToObject(formData));
    await requireAnyInCompany(
      [PERMISSIONS.SAFETY_MANAGE, PERMISSIONS.SAFETY_INVESTIGATE],
      input.company_id,
    );

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();
    const { error } = await supabase.from("ppe_issues").insert({
      company_id: input.company_id,
      employee_id: input.employee_id,
      ppe_type_id: input.ppe_type_id,
      issued_on: input.issued_on ?? undefined,
      quantity: input.quantity ?? 1,
      size: input.size,
      serial_number: input.serial_number,
      fit_tested_on: input.fit_tested_on,
      note: input.note,
      issued_by: ctx.userId,
      status: "issued",
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.ppe_issued",
      entityType: "ppe_issues",
      companyId: input.company_id,
      entityId: input.employee_id,
      newValues: { ppe_type_id: input.ppe_type_id, quantity: input.quantity ?? 1 },
    });

    revalidatePath(PPE_PATH);
    revalidatePath(MY_SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const returnPpeSchema = z.object({
  issue_id: uuidSchema,
  outcome: z.enum(["returned", "replaced", "damaged", "lost"]),
  returned_on: optionalDate,
  condition_on_return: optionalText(300),
});

/** Take PPE back in, or record that it was damaged or lost. */
export async function returnPpeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(returnPpeSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: issue } = await supabase
      .from("ppe_issues")
      .select("id, company_id, status")
      .eq("id", input.issue_id)
      .maybeSingle();
    if (!issue) return fail("NOT_FOUND", "PPE issue not found.");
    if (issue.status !== "issued") {
      return fail("CONFLICT", "This item is no longer on issue.");
    }
    await requireAnyInCompany(
      [PERMISSIONS.SAFETY_MANAGE, PERMISSIONS.SAFETY_INVESTIGATE],
      issue.company_id,
    );

    const { error } = await supabase
      .from("ppe_issues")
      .update({
        status: input.outcome,
        returned_on: input.returned_on ?? new Date().toISOString().slice(0, 10),
        condition_on_return: input.condition_on_return,
      })
      .eq("id", input.issue_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.ppe_returned",
      entityType: "ppe_issues",
      entityId: input.issue_id,
      companyId: issue.company_id,
      previousValues: { status: issue.status },
      newValues: { status: input.outcome },
    });

    revalidatePath(PPE_PATH);
    revalidatePath(MY_SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Confirm receipt of an issued item.
 *
 * Acknowledgement goes through `acknowledge_ppe_issue`, which lets an employee
 * record receipt of equipment issued to them and nothing else about the issue.
 * `ppe_issues` RLS admits updates only from `safety.manage` or
 * `safety.investigate` — correct for changing what was issued, wrong for
 * confirming you received it, which is the employee's own act and the evidence
 * that the handover happened (migration 61).
 */
export async function acknowledgePpeIssueAction(issueId: string): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, issueId);
    const supabase = await getServerSupabase();

    const { data: issue } = await supabase
      .from("ppe_issues")
      .select("id, company_id, employee_id, employee_acknowledged_at")
      .eq("id", issueId)
      .maybeSingle();
    if (!issue) return fail("NOT_FOUND", "PPE issue not found.");
    if (issue.employee_acknowledged_at) {
      return fail("CONFLICT", "You have already confirmed this item.");
    }

    const ownEmployeeId = await currentEmployeeId();
    const isOwn = ownEmployeeId !== null && ownEmployeeId === issue.employee_id;

    if (isOwn) {
      const { error } = await supabase.rpc("acknowledge_ppe_issue", {
        p_issue: issueId,
      });
      if (error) return sqlFail(error);
    } else {
      // Someone recording it on the employee's behalf needs the safety
      // permissions, and writes through the ordinary policy.
      await requireAnyInCompany(
        [PERMISSIONS.SAFETY_MANAGE, PERMISSIONS.SAFETY_INVESTIGATE],
        issue.company_id,
      );
      const { error } = await supabase
        .from("ppe_issues")
        .update({ employee_acknowledged_at: new Date().toISOString() })
        .eq("id", issueId);
      if (error) return sqlFail(error);
    }

    await writeAudit({
      action: "safety.ppe_acknowledged",
      entityType: "ppe_issues",
      entityId: issueId,
      companyId: issue.company_id,
    });

    revalidatePath(MY_SAFETY_PATH);
    revalidatePath(PPE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Inspections
// ---------------------------------------------------------------------------

const scheduleInspectionSchema = z.object({
  company_id: uuidSchema,
  inspection_type: z.enum([
    "workplace",
    "equipment",
    "fire",
    "electrical",
    "housekeeping",
    "audit",
    "external",
    "drill",
    "other",
  ]),
  area: optionalText(200),
  branch_id: optionalUuid,
  department_id: optionalUuid,
  scheduled_for: requiredDate,
  inspector_employee_id: optionalUuid,
  external_inspector: optionalText(150),
});

/** Put an inspection in the diary. */
export async function scheduleInspectionAction(
  _prev: ActionResult<{ inspectionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ inspectionId: string }>> {
  try {
    const input = parseOrThrow(scheduleInspectionSchema, formDataToObject(formData));
    await requireAnyInCompany(
      [PERMISSIONS.SAFETY_INSPECT, PERMISSIONS.SAFETY_INVESTIGATE],
      input.company_id,
    );

    const supabase = await getServerSupabase();
    const ctx = await getAccessContext();

    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: input.company_id,
      p_entity: "hse_inspection",
    });

    const inspectionId = crypto.randomUUID();
    const { error } = await supabase.from("hse_inspections").insert({
      id: inspectionId,
      company_id: input.company_id,
      reference: allocated ? `INSP-${allocated}` : null,
      inspection_type: input.inspection_type,
      area: input.area,
      branch_id: input.branch_id,
      department_id: input.department_id,
      scheduled_for: input.scheduled_for,
      inspector_employee_id: input.inspector_employee_id,
      external_inspector: input.external_inspector,
      status: "scheduled",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.inspection_scheduled",
      entityType: "hse_inspections",
      entityId: inspectionId,
      companyId: input.company_id,
      newValues: {
        inspection_type: input.inspection_type,
        scheduled_for: input.scheduled_for,
      },
    });

    revalidatePath(INSPECTIONS_PATH);
    revalidatePath(SAFETY_PATH);
    return ok({ inspectionId });
  } catch (err) {
    return toActionResult(err);
  }
}

const recordInspectionSchema = z.object({
  inspection_id: uuidSchema,
  carried_out_on: requiredDate,
  inspector_employee_id: optionalUuid,
  external_inspector: optionalText(150),
  score: optionalNumber(0, 9999),
  max_score: optionalNumber(0, 9999),
  summary: optionalText(2000),
  next_due_on: optionalDate,
});

/** Record that an inspection happened, and what it came to. */
export async function recordInspectionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(recordInspectionSchema, formDataToObject(formData));
    if (
      input.score !== null &&
      input.max_score !== null &&
      input.score > input.max_score
    ) {
      return fail("VALIDATION_ERROR", "The score cannot be higher than the maximum.");
    }

    const supabase = await getServerSupabase();
    const { data: inspection } = await supabase
      .from("hse_inspections")
      .select("id, company_id")
      .eq("id", input.inspection_id)
      .maybeSingle();
    if (!inspection) return fail("NOT_FOUND", "Inspection not found.");
    await requireAnyInCompany(
      [PERMISSIONS.SAFETY_INSPECT, PERMISSIONS.SAFETY_INVESTIGATE],
      inspection.company_id,
    );

    const { error } = await supabase
      .from("hse_inspections")
      .update({
        carried_out_on: input.carried_out_on,
        inspector_employee_id: input.inspector_employee_id,
        external_inspector: input.external_inspector,
        score: input.score,
        max_score: input.max_score,
        summary: input.summary,
        next_due_on: input.next_due_on,
        status: "completed",
      })
      .eq("id", input.inspection_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.inspection_recorded",
      entityType: "hse_inspections",
      entityId: input.inspection_id,
      companyId: inspection.company_id,
      newValues: { carried_out_on: input.carried_out_on, score: input.score },
    });

    revalidatePath(INSPECTIONS_PATH);
    revalidatePath(SAFETY_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const findingSchema = z.object({
  inspection_id: uuidSchema,
  finding: z.string().trim().min(5, "Describe what was found.").max(1000),
  risk_rating: z.enum(RISK_RATINGS),
  location: optionalText(200),
});

/** Add a finding to an inspection, with the risk it carries. */
export async function addInspectionFindingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(findingSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: inspection } = await supabase
      .from("hse_inspections")
      .select("id, company_id")
      .eq("id", input.inspection_id)
      .maybeSingle();
    if (!inspection) return fail("NOT_FOUND", "Inspection not found.");
    await requireAnyInCompany(
      [PERMISSIONS.SAFETY_INSPECT, PERMISSIONS.SAFETY_INVESTIGATE],
      inspection.company_id,
    );

    const { error } = await supabase.from("hse_inspection_findings").insert({
      inspection_id: input.inspection_id,
      finding: input.finding,
      risk_rating: input.risk_rating,
      location: input.location,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "safety.inspection_finding_added",
      entityType: "hse_inspection_findings",
      entityId: input.inspection_id,
      companyId: inspection.company_id,
      newValues: { risk_rating: input.risk_rating },
    });

    revalidatePath(INSPECTIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Return to work
// ---------------------------------------------------------------------------

const returnToWorkSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  injury_id: optionalUuid,
  /** Only used to send the caller back to the right page afterwards. */
  incident_id: optionalUuid,
  absence_start: requiredDate,
  absence_end: optionalDate,
  interview_held_on: optionalDate,
  interviewer_employee_id: optionalUuid,
  fit_for_full_duties: z
    .string()
    .trim()
    .optional()
    .transform((value) =>
      value === "yes" ? true : value === "no" ? false : null,
    ),
  restrictions: optionalText(2000),
  adjustments_agreed: optionalText(2000),
  review_date: optionalDate,
  status: z.enum(["planned", "phased", "full_duties", "ongoing_adjustments", "closed"]),
  notes: optionalText(2000),
});

/**
 * Record a return-to-work plan. This is health information, so it sits behind
 * the same permissions the database enforces — the employee, their manager
 * (who has to make the adjustments), and medical-permission holders can read
 * it; writing needs `employees.read_medical` or `safety.investigate`.
 */
export async function recordReturnToWorkAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(returnToWorkSchema, formDataToObject(formData));
    if (input.absence_end && input.absence_end < input.absence_start) {
      return fail("VALIDATION_ERROR", "The absence cannot end before it started.");
    }
    await requireAnyInCompany(
      [PERMISSIONS.EMPLOYEES_READ_MEDICAL, PERMISSIONS.SAFETY_INVESTIGATE],
      input.company_id,
    );

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();
    const { error } = await supabase.from("return_to_work").insert({
      company_id: input.company_id,
      employee_id: input.employee_id,
      injury_id: input.injury_id,
      absence_start: input.absence_start,
      absence_end: input.absence_end,
      interview_held_on: input.interview_held_on,
      interviewer_employee_id: input.interviewer_employee_id,
      fit_for_full_duties: input.fit_for_full_duties,
      restrictions: input.restrictions,
      adjustments_agreed: input.adjustments_agreed,
      review_date: input.review_date,
      status: input.status,
      notes: input.notes,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // Field names and status only: the restrictions themselves are health
    // information and stay out of the audit payload.
    await writeAudit({
      action: "safety.return_to_work_recorded",
      entityType: "return_to_work",
      entityId: input.employee_id,
      companyId: input.company_id,
      newValues: { status: input.status, fields: ["restrictions", "adjustments_agreed"] },
    });

    revalidatePath(MY_SAFETY_PATH);
    revalidatePath(SAFETY_PATH);
    if (input.incident_id) revalidatePath(incidentPath(input.incident_id));
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
