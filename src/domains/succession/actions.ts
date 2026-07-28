"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Succession and retention writes (SUC-001).
 *
 * Two rules shape this file:
 *
 *   * Succession and retention records are restricted to succession permission
 *     holders. Being named as a successor — or as a retention risk — is not
 *     something the subject or their manager is automatically shown, so no
 *     action here widens that.
 *   * Retention risk is a judgement recorded by a person with the reasoning
 *     attached. There is no scoring, no inference, and no derivation from
 *     tenure, pay, or performance. The database enforces a minimum reasoning
 *     length; this file refuses the write before it reaches that check so the
 *     message is a sentence rather than a constraint name.
 */

const SUCCESSION_PATH = "/succession";
const MY_TRAINING_PATH = "/my/training";

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", error.message?.replace(/^.*?: /, "") ?? "Not permitted.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That record already exists.");
  }
  if (error?.code === "23514") {
    return fail(
      "VALIDATION_ERROR",
      "The record was refused: reasoning of at least 10 characters is required.",
    );
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

// Shared field helpers --------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on", z.boolean());

const requiredInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : Number(v)),
    z.number().int().min(min).max(max),
  );

const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(min).max(max).nullable(),
  );

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const READINESS = [
  "ready_now",
  "ready_1_2_years",
  "ready_3_5_years",
  "developing",
  "not_ready",
] as const;

/** The company a critical role belongs to, which authorises every child write. */
async function criticalRoleContext(roleId: string) {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("critical_roles")
    .select("id, company_id, title")
    .eq("id", roleId)
    .maybeSingle();
  return data ?? null;
}

// ---------------------------------------------------------------------------
// Critical roles
// ---------------------------------------------------------------------------

const criticalRoleFields = {
  position_id: optionalUuid,
  employee_id: optionalUuid,
  title: z.string().trim().min(3, "Name the role").max(150),
  department_id: optionalUuid,
  criticality: z.enum(["medium", "high", "critical"]),
  reason: optionalText(1000),
  impact_if_vacant: optionalText(1000),
  vacancy_risk: z.enum(["low", "medium", "high"]),
  minimum_successors: requiredInt(0, 20),
  review_due: optionalDate,
};

const createCriticalRoleSchema = z.object({
  company_id: uuidSchema,
  ...criticalRoleFields,
});

export async function createCriticalRoleAction(
  _prev: ActionResult<{ roleId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ roleId: string }>> {
  try {
    const input = parseOrThrow(createCriticalRoleSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.SUCCESSION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("critical_roles")
      .insert({
        company_id: input.company_id,
        position_id: input.position_id,
        employee_id: input.employee_id,
        title: input.title,
        department_id: input.department_id,
        criticality: input.criticality,
        reason: input.reason,
        impact_if_vacant: input.impact_if_vacant,
        vacancy_risk: input.vacancy_risk,
        minimum_successors: input.minimum_successors,
        review_due: input.review_due,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "succession.critical_role_created",
      entityType: "critical_roles",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        title: input.title,
        criticality: input.criticality,
        minimum_successors: input.minimum_successors,
      },
    });
    revalidatePath(SUCCESSION_PATH);
    return ok({ roleId: created.id });
  } catch (err) {
    return toActionResult(err);
  }
}

const updateCriticalRoleSchema = z.object({
  critical_role_id: uuidSchema,
  ...criticalRoleFields,
  is_archived: checkbox,
});

export async function updateCriticalRoleAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateCriticalRoleSchema, formDataToObject(formData));
    const existing = await criticalRoleContext(input.critical_role_id);
    if (!existing) return fail("NOT_FOUND", "Critical role not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.SUCCESSION_MANAGE,
      existing.company_id,
    );
    const supabase = await getServerSupabase();

    const { error } = await supabase
      .from("critical_roles")
      .update({
        position_id: input.position_id,
        employee_id: input.employee_id,
        title: input.title,
        department_id: input.department_id,
        criticality: input.criticality,
        reason: input.reason,
        impact_if_vacant: input.impact_if_vacant,
        vacancy_risk: input.vacancy_risk,
        minimum_successors: input.minimum_successors,
        review_due: input.review_due,
        is_archived: input.is_archived,
        updated_by: ctx.userId,
      })
      .eq("id", input.critical_role_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "succession.critical_role_updated",
      entityType: "critical_roles",
      entityId: input.critical_role_id,
      companyId: existing.company_id,
      previousValues: { title: existing.title },
      newValues: {
        title: input.title,
        criticality: input.criticality,
        minimum_successors: input.minimum_successors,
        is_archived: input.is_archived,
      },
    });
    revalidatePath(SUCCESSION_PATH);
    revalidatePath(`${SUCCESSION_PATH}/${input.critical_role_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Succession candidates
// ---------------------------------------------------------------------------
//
// A nomination without reasoning is an opinion nobody can check, so strengths
// and development needs are required at the point the name is put forward.

const candidateFields = {
  readiness: z.enum(READINESS),
  readiness_note: optionalText(1000),
  strengths: z
    .string()
    .trim()
    .min(10, "Say what this person brings to the role")
    .max(1000),
  development_needs: z
    .string()
    .trim()
    .min(10, "Say what still has to be developed before they could step in")
    .max(1000),
  supporting_review_id: optionalUuid,
  last_reviewed_on: optionalDate,
};

const nominateSchema = z.object({
  critical_role_id: uuidSchema,
  employee_id: uuidSchema,
  ...candidateFields,
});

export async function nominateSuccessorAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(nominateSchema, formDataToObject(formData));
    const role = await criticalRoleContext(input.critical_role_id);
    if (!role) return fail("NOT_FOUND", "Critical role not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.SUCCESSION_MANAGE,
      role.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    if (employee.company_id !== role.company_id) {
      return fail("VALIDATION_ERROR", "That employee belongs to another company.");
    }

    const { data: created, error } = await supabase
      .from("succession_candidates")
      .insert({
        critical_role_id: input.critical_role_id,
        employee_id: input.employee_id,
        readiness: input.readiness,
        readiness_note: input.readiness_note,
        strengths: input.strengths,
        development_needs: input.development_needs,
        supporting_review_id: input.supporting_review_id,
        last_reviewed_on: input.last_reviewed_on,
        nominated_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "That employee is already a candidate for this role.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "succession.candidate_nominated",
      entityType: "succession_candidates",
      entityId: created.id,
      companyId: role.company_id,
      newValues: {
        critical_role_id: input.critical_role_id,
        employee_id: input.employee_id,
        readiness: input.readiness,
      },
    });
    revalidatePath(SUCCESSION_PATH);
    revalidatePath(`${SUCCESSION_PATH}/${input.critical_role_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateCandidateSchema = z.object({
  candidate_id: uuidSchema,
  ...candidateFields,
  status: z.enum(["active", "appointed", "declined"]),
});

export async function updateSuccessionCandidateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateCandidateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: candidate } = await supabase
      .from("succession_candidates")
      .select("id, critical_role_id, employee_id, readiness, status")
      .eq("id", input.candidate_id)
      .maybeSingle();
    if (!candidate) return fail("NOT_FOUND", "Candidate not found.");
    const role = await criticalRoleContext(candidate.critical_role_id);
    if (!role) return fail("NOT_FOUND", "Critical role not found.");
    await requirePermissionInCompany(PERMISSIONS.SUCCESSION_MANAGE, role.company_id);

    if (candidate.status === "withdrawn") {
      return fail(
        "CONFLICT",
        "That nomination was withdrawn. Nominate the employee again to reconsider them.",
      );
    }

    const { error } = await supabase
      .from("succession_candidates")
      .update({
        readiness: input.readiness,
        readiness_note: input.readiness_note,
        strengths: input.strengths,
        development_needs: input.development_needs,
        supporting_review_id: input.supporting_review_id,
        last_reviewed_on: input.last_reviewed_on,
        status: input.status,
      })
      .eq("id", input.candidate_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "succession.candidate_updated",
      entityType: "succession_candidates",
      entityId: input.candidate_id,
      companyId: role.company_id,
      previousValues: { readiness: candidate.readiness, status: candidate.status },
      newValues: { readiness: input.readiness, status: input.status },
    });
    revalidatePath(SUCCESSION_PATH);
    revalidatePath(`${SUCCESSION_PATH}/${candidate.critical_role_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function withdrawSuccessionCandidateAction(
  candidateId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, candidateId);
    const trimmed = reason?.trim() ?? "";
    if (trimmed.length < 10) {
      return fail(
        "VALIDATION_ERROR",
        "Withdrawing a nomination requires a reason of at least 10 characters.",
      );
    }
    const supabase = await getServerSupabase();

    const { data: candidate } = await supabase
      .from("succession_candidates")
      .select("id, critical_role_id, readiness, readiness_note, status")
      .eq("id", candidateId)
      .maybeSingle();
    if (!candidate) return fail("NOT_FOUND", "Candidate not found.");
    const role = await criticalRoleContext(candidate.critical_role_id);
    if (!role) return fail("NOT_FOUND", "Critical role not found.");
    await requirePermissionInCompany(PERMISSIONS.SUCCESSION_MANAGE, role.company_id);

    if (candidate.status === "withdrawn") {
      return fail("CONFLICT", "That nomination has already been withdrawn.");
    }

    // The reason is appended to the readiness note as well as the audit entry,
    // so the record itself explains why the name came off the list.
    const note = candidate.readiness_note
      ? `${candidate.readiness_note}\n\nWithdrawn: ${trimmed}`
      : `Withdrawn: ${trimmed}`;

    const { error } = await supabase
      .from("succession_candidates")
      .update({ status: "withdrawn", readiness_note: note.slice(0, 4000) })
      .eq("id", candidateId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "succession.candidate_withdrawn",
      entityType: "succession_candidates",
      entityId: candidateId,
      companyId: role.company_id,
      previousValues: { status: candidate.status },
      newValues: { status: "withdrawn" },
      reason: trimmed,
    });
    revalidatePath(SUCCESSION_PATH);
    revalidatePath(`${SUCCESSION_PATH}/${candidate.critical_role_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Career paths
// ---------------------------------------------------------------------------

const careerPathSchema = z.object({
  company_id: uuidSchema,
  name: z.string().trim().min(3, "Name the path").max(150),
  description: optionalText(1000),
  from_position_id: optionalUuid,
  to_position_id: optionalUuid,
  from_grade_id: optionalUuid,
  to_grade_id: optionalUuid,
  typical_years: optionalNumber(0, 60),
  requirements: optionalText(1000),
});

export async function createCareerPathAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(careerPathSchema, formDataToObject(formData));
    if (!input.to_position_id && !input.to_grade_id) {
      return fail(
        "VALIDATION_ERROR",
        "A path has to lead somewhere: choose the position or grade it leads to.",
        { to_position_id: ["Choose the position or grade this path leads to."] },
      );
    }
    if (
      input.from_position_id &&
      input.to_position_id &&
      input.from_position_id === input.to_position_id
    ) {
      return fail("VALIDATION_ERROR", "A path cannot start and end at the same position.", {
        to_position_id: ["Choose a different destination."],
      });
    }
    await requirePermissionInCompany(PERMISSIONS.SUCCESSION_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("career_paths")
      .insert({
        company_id: input.company_id,
        name: input.name,
        description: input.description,
        from_position_id: input.from_position_id,
        to_position_id: input.to_position_id,
        from_grade_id: input.from_grade_id,
        to_grade_id: input.to_grade_id,
        typical_years: input.typical_years,
        requirements: input.requirements,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "succession.career_path_created",
      entityType: "career_paths",
      entityId: created.id,
      companyId: input.company_id,
      newValues: { name: input.name, to_position_id: input.to_position_id },
    });
    revalidatePath(SUCCESSION_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Career interests — the employee's own statement about where they want to go
// ---------------------------------------------------------------------------

const careerInterestSchema = z.object({
  employee_id: uuidSchema,
  interest_id: optionalUuid,
  career_path_id: optionalUuid,
  target_position_id: optionalUuid,
  aspiration: optionalText(1000),
  mobility: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.enum(["none", "same_city", "national", "regional", "international"]).nullable(),
  ),
  expressed_on: z.iso.date({ message: "Enter a valid date" }),
});

/**
 * Record or amend a career interest. The employee may do this for themselves —
 * an aspiration is theirs to state — and succession managers may record one on
 * someone's behalf after a conversation.
 */
export async function saveCareerInterestAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(careerInterestSchema, formDataToObject(formData));
    if (!input.career_path_id && !input.target_position_id && !input.aspiration) {
      return fail(
        "VALIDATION_ERROR",
        "Say what the interest is: choose a path or position, or describe it.",
        { aspiration: ["Choose a path or position, or write an aspiration."] },
      );
    }
    await getAccessContext();
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");

    // Own record, or succession.manage in that employee's company — the same
    // two routes the RLS policy allows.
    const { data: ownEmployeeId } = await supabase.rpc("current_employee_id");
    const isOwn = ownEmployeeId === input.employee_id;
    if (!isOwn) {
      await requirePermissionInCompany(
        PERMISSIONS.SUCCESSION_MANAGE,
        employee.company_id,
      );
    }

    const values = {
      employee_id: input.employee_id,
      career_path_id: input.career_path_id,
      target_position_id: input.target_position_id,
      aspiration: input.aspiration,
      mobility: input.mobility,
      expressed_on: input.expressed_on,
    };

    let interestId = input.interest_id;
    if (interestId) {
      const { data: existing } = await supabase
        .from("employee_career_interests")
        .select("id, employee_id")
        .eq("id", interestId)
        .maybeSingle();
      if (!existing) return fail("NOT_FOUND", "Career interest not found.");
      if (existing.employee_id !== input.employee_id) {
        return fail("VALIDATION_ERROR", "That entry belongs to another employee.");
      }
      const { error } = await supabase
        .from("employee_career_interests")
        .update(values)
        .eq("id", interestId);
      if (error) return sqlFail(error);
    } else {
      const { data: created, error } = await supabase
        .from("employee_career_interests")
        .insert(values)
        .select("id")
        .single();
      if (error || !created) return sqlFail(error);
      interestId = created.id;
    }

    await writeAudit({
      action: input.interest_id
        ? "succession.career_interest_updated"
        : "succession.career_interest_recorded",
      entityType: "employee_career_interests",
      entityId: interestId,
      companyId: employee.company_id,
      newValues: {
        employee_id: input.employee_id,
        career_path_id: input.career_path_id,
        target_position_id: input.target_position_id,
        mobility: input.mobility,
        recorded_by_self: isOwn,
      },
    });
    revalidatePath(MY_TRAINING_PATH);
    revalidatePath(SUCCESSION_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function deleteCareerInterestAction(
  interestId: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, interestId);
    const supabase = await getServerSupabase();

    const { data: interest } = await supabase
      .from("employee_career_interests")
      .select("id, employee_id")
      .eq("id", interestId)
      .maybeSingle();
    if (!interest) return fail("NOT_FOUND", "Career interest not found.");

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", interest.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");

    const { data: ownEmployeeId } = await supabase.rpc("current_employee_id");
    if (ownEmployeeId !== interest.employee_id) {
      await requirePermissionInCompany(
        PERMISSIONS.SUCCESSION_MANAGE,
        employee.company_id,
      );
    }

    const { error } = await supabase
      .from("employee_career_interests")
      .delete()
      .eq("id", interestId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "succession.career_interest_removed",
      entityType: "employee_career_interests",
      entityId: interestId,
      companyId: employee.company_id,
      previousValues: { employee_id: interest.employee_id },
    });
    revalidatePath(MY_TRAINING_PATH);
    revalidatePath(SUCCESSION_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Retention assessments
// ---------------------------------------------------------------------------

const retentionSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  assessed_on: z.iso.date({ message: "Enter a valid assessment date" }),
  risk_level: z.enum(["low", "medium", "high"]),
  impact_level: z.enum(["low", "medium", "high", "critical"]),
  // The database enforces 10 characters; the message here is the one a person
  // should actually read.
  reasoning: z
    .string()
    .trim()
    .min(
      10,
      "State the basis for this judgement — at least 10 characters. Risk is never inferred for you.",
    )
    .max(2000),
  retention_actions: optionalText(2000),
  review_due: optionalDate,
});

/**
 * Record a retention judgement about one employee. Deliberately a human
 * statement: there is no score, no model, and nothing derived from other data.
 * The reasoning is mandatory because a label without a basis is not something
 * anyone can challenge or correct.
 */
export async function recordRetentionAssessmentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(retentionSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.SUCCESSION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    if (employee.company_id !== input.company_id) {
      return fail("VALIDATION_ERROR", "That employee belongs to another company.");
    }

    const { data: created, error } = await supabase
      .from("retention_assessments")
      .insert({
        company_id: input.company_id,
        employee_id: input.employee_id,
        assessed_on: input.assessed_on,
        risk_level: input.risk_level,
        impact_level: input.impact_level,
        reasoning: input.reasoning,
        retention_actions: input.retention_actions,
        review_due: input.review_due,
        assessed_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    // The reasoning is a narrative judgement about a named person; the audit
    // entry records that an assessment was made and at what level, not the text.
    await writeAudit({
      action: "succession.retention_assessment_recorded",
      entityType: "retention_assessments",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        employee_id: input.employee_id,
        risk_level: input.risk_level,
        impact_level: input.impact_level,
        assessed_on: input.assessed_on,
      },
    });
    revalidatePath(SUCCESSION_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
