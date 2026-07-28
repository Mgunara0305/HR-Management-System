"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  getAccessContext,
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import {
  AppError,
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import {
  codeSchema,
  formDataToObject,
  nameSchema,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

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

// Shared field shapes. z.coerce is avoided deliberately: preprocess keeps the
// empty-string case (an untouched form field) distinguishable from a real zero.
const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v),
    z.string().trim().max(max).nullable(),
  );

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const integer = (min: number, max: number, fallback: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? fallback : Number(v)),
    z.number().int().min(min).max(max),
  );

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

const OWNER_ROLES = [
  "hr",
  "line_manager",
  "it",
  "facilities",
  "finance",
  "employee",
  "other",
] as const;

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const templateSchema = z.object({
  id: optionalUuid,
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  description: optionalText(500),
  applies_to_employment_type: optionalText(40),
  is_default: checkbox,
  is_archived: checkbox,
});

/**
 * Create or update an onboarding template. A template is company configuration,
 * so it is gated on onboarding.manage for that company — the same test the RLS
 * policy applies.
 */
export async function saveOnboardingTemplateAction(
  _prev: ActionResult<{ templateId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ templateId: string }>> {
  try {
    const input = parseOrThrow(templateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ONBOARDING_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const values = {
      code: input.code,
      name: input.name,
      description: input.description,
      applies_to_employment_type: input.applies_to_employment_type,
      is_default: input.is_default,
      is_archived: input.is_archived,
    };

    let templateId = input.id;
    if (templateId) {
      const { data, error } = await supabase
        .from("onboarding_templates")
        .update(values)
        .eq("id", templateId)
        .select("id");
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another template in this company uses that code.");
        }
        return sqlFail(error);
      }
      // RLS filters an update to zero rows rather than raising.
      if (!data || data.length === 0) {
        return fail("FORBIDDEN", "You cannot change this template.");
      }
    } else {
      const { data, error } = await supabase
        .from("onboarding_templates")
        .insert({ ...values, company_id: input.company_id })
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another template in this company uses that code.");
        }
        return sqlFail(error);
      }
      templateId = data.id;
    }

    await writeAudit({
      action: input.id ? "onboarding.template_updated" : "onboarding.template_created",
      entityType: "onboarding_templates",
      entityId: templateId,
      companyId: input.company_id,
      newValues: { code: input.code, name: input.name, is_default: input.is_default },
    });
    revalidatePath("/onboarding/templates");
    return ok({ templateId });
  } catch (err) {
    return toActionResult(err);
  }
}

const templateTaskSchema = z.object({
  id: optionalUuid,
  template_id: uuidSchema,
  code: codeSchema,
  title: z.string().trim().min(3, "Give the task a title").max(150),
  description: optionalText(500),
  task_order: integer(1, 9999, 100),
  owner_role: z.enum(OWNER_ROLES),
  due_offset_days: integer(0, 365, 0),
  is_mandatory: checkbox,
  requires_evidence: checkbox,
  evidence_note: optionalText(300),
  depends_on_task_id: optionalUuid,
});

/**
 * Create or update a task inside a template, including its dependency on
 * another task of the same template. Self-references, cross-template
 * references and loops are refused by a database trigger whose message is
 * surfaced to the caller unchanged.
 */
export async function saveTemplateTaskAction(
  _prev: ActionResult<{ taskId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ taskId: string }>> {
  try {
    const input = parseOrThrow(templateTaskSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: template } = await supabase
      .from("onboarding_templates")
      .select("id, company_id, code")
      .eq("id", input.template_id)
      .maybeSingle();
    if (!template) return fail("NOT_FOUND", "Template not found.");

    // A template with no company is a group-wide default.
    if (template.company_id) {
      await requirePermissionInCompany(
        PERMISSIONS.ONBOARDING_MANAGE,
        template.company_id,
      );
    } else {
      await requirePermission(PERMISSIONS.ONBOARDING_MANAGE);
    }

    const values = {
      code: input.code,
      title: input.title,
      description: input.description,
      task_order: input.task_order,
      owner_role: input.owner_role,
      due_offset_days: input.due_offset_days,
      is_mandatory: input.is_mandatory,
      requires_evidence: input.requires_evidence,
      evidence_note: input.evidence_note,
      depends_on_task_id: input.depends_on_task_id,
    };

    let taskId = input.id;
    if (taskId) {
      const { data, error } = await supabase
        .from("onboarding_template_tasks")
        .update(values)
        .eq("id", taskId)
        .select("id");
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another task in this template uses that code.");
        }
        return sqlFail(error);
      }
      if (!data || data.length === 0) {
        return fail("FORBIDDEN", "You cannot change this task.");
      }
    } else {
      const { data, error } = await supabase
        .from("onboarding_template_tasks")
        .insert({ ...values, template_id: input.template_id })
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another task in this template uses that code.");
        }
        return sqlFail(error);
      }
      taskId = data.id;
    }

    await writeAudit({
      action: input.id
        ? "onboarding.template_task_updated"
        : "onboarding.template_task_created",
      entityType: "onboarding_template_tasks",
      entityId: taskId,
      companyId: template.company_id,
      newValues: {
        template: template.code,
        code: input.code,
        owner_role: input.owner_role,
        depends_on_task_id: input.depends_on_task_id,
      },
    });
    revalidatePath("/onboarding/templates");
    return ok({ taskId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

const createPlanSchema = z.object({
  employee_id: uuidSchema,
  template_id: uuidSchema,
  start_date: z.iso.date({ message: "Enter a valid start date" }),
  application_id: optionalUuid,
});

/**
 * Build a plan and its tasks from a template. The RPC copies the template
 * tasks, converts each due offset into a real date, rewires the dependencies
 * onto the new task ids, and starts every dependent task blocked. It writes its
 * own audit entry inside the same transaction, so this action does not add a
 * second one.
 */
export async function createOnboardingPlanAction(
  _prev: ActionResult<{ planId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ planId: string }>> {
  try {
    const input = parseOrThrow(createPlanSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    await requirePermissionInCompany(
      PERMISSIONS.ONBOARDING_MANAGE,
      employee.company_id,
    );

    const { data, error } = await supabase.rpc("create_onboarding_plan", {
      p_employee: input.employee_id,
      p_template: input.template_id,
      p_start_date: input.start_date,
      p_application: input.application_id ?? undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath("/onboarding");
    return ok({ planId: data as string });
  } catch (err) {
    return toActionResult(err);
  }
}

interface TaskContext {
  taskId: string;
  planId: string;
  companyId: string;
  title: string;
  canManage: boolean;
}

/**
 * Load a task with the plan it belongs to and decide whether the caller may
 * act on it. RLS lets an onboarding administrator, the task's own owner, and
 * the new starter's line manager update a task; this mirrors the first two
 * paths, and every write below is still filtered by the policy itself.
 */
async function resolveTaskAccess(taskId: string): Promise<TaskContext> {
  parseOrThrow(uuidSchema, taskId);
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: task } = await supabase
    .from("onboarding_tasks")
    .select("id, plan_id, title, owner_employee_id")
    .eq("id", taskId)
    .maybeSingle();
  // RLS hides tasks outside the caller's scope; treat them as missing.
  if (!task) {
    throw new AppError("NOT_FOUND", "Onboarding task not found.");
  }

  const { data: plan } = await supabase
    .from("onboarding_plans")
    .select("id, company_id")
    .eq("id", task.plan_id)
    .maybeSingle();
  if (!plan) {
    throw new AppError("NOT_FOUND", "Onboarding plan not found.");
  }

  const [{ data: allowed }, { data: employeeId }] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.ONBOARDING_MANAGE,
      target_company: plan.company_id,
    }),
    supabase.rpc("current_employee_id"),
  ]);

  const canManage = allowed === true;
  const isOwner =
    task.owner_employee_id !== null && task.owner_employee_id === employeeId;
  if (!canManage && !isOwner) {
    throw new AppError(
      "FORBIDDEN",
      "Only the task owner or an onboarding administrator can action this task.",
    );
  }

  return {
    taskId: task.id,
    planId: plan.id,
    companyId: plan.company_id,
    title: task.title,
    canManage,
  };
}

/**
 * A task that is waiting on another starts life blocked. Nothing in the
 * database releases it once its predecessor is settled, so releasing the
 * followers is done here — it is bookkeeping, not a rule the database owns.
 */
async function releaseDependents(planId: string, taskId: string): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase
    .from("onboarding_tasks")
    .update({ status: "pending" })
    .eq("plan_id", planId)
    .eq("depends_on_task_id", taskId)
    .eq("status", "blocked");
}

/**
 * Mark a task complete. Two rules belong to the database and are deliberately
 * not repeated here: a task that requires evidence needs an evidence document,
 * and a task whose predecessor is still outstanding cannot be completed. Both
 * raise messages that are passed back to the caller word for word.
 */
export async function completeOnboardingTaskAction(
  taskId: string,
  evidenceDocumentId?: string | null,
  notes?: string | null,
): Promise<ActionResult> {
  try {
    const task = await resolveTaskAccess(taskId);
    if (evidenceDocumentId) parseOrThrow(uuidSchema, evidenceDocumentId);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("onboarding_tasks")
      .update({
        status: "completed",
        evidence_document_id: evidenceDocumentId || null,
        notes: notes?.trim() || null,
      })
      .eq("id", task.taskId)
      .select("id");
    if (error) return sqlFail(error);
    if (!data || data.length === 0) {
      return fail("FORBIDDEN", "You cannot update this task.");
    }

    await releaseDependents(task.planId, task.taskId);
    await writeAudit({
      action: "onboarding.task_completed",
      entityType: "onboarding_tasks",
      entityId: task.taskId,
      companyId: task.companyId,
      newValues: {
        title: task.title,
        evidence_document_id: evidenceDocumentId || null,
      },
    });
    revalidatePath(`/onboarding/${task.planId}`);
    revalidatePath("/onboarding");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Waive a task. The reason is not validated here — the database requires at
 * least five characters and says so itself.
 */
export async function waiveOnboardingTaskAction(
  taskId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const task = await resolveTaskAccess(taskId);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("onboarding_tasks")
      .update({ status: "waived", waiver_reason: reason?.trim() ?? "" })
      .eq("id", task.taskId)
      .select("id");
    if (error) return sqlFail(error);
    if (!data || data.length === 0) {
      return fail("FORBIDDEN", "You cannot update this task.");
    }

    await releaseDependents(task.planId, task.taskId);
    await writeAudit({
      action: "onboarding.task_waived",
      entityType: "onboarding_tasks",
      entityId: task.taskId,
      companyId: task.companyId,
      newValues: { title: task.title },
      reason: reason?.trim() ?? null,
    });
    revalidatePath(`/onboarding/${task.planId}`);
    revalidatePath("/onboarding");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Move a task to a different owner. Reassignment is an administrative act, so
 * unlike completing a task it is restricted to onboarding.manage.
 */
export async function reassignOnboardingTaskAction(
  taskId: string,
  ownerRole: string,
  ownerEmployeeId?: string | null,
): Promise<ActionResult> {
  try {
    const task = await resolveTaskAccess(taskId);
    if (!task.canManage) {
      return fail(
        "FORBIDDEN",
        "Only an onboarding administrator can reassign a task.",
      );
    }
    const role = parseOrThrow(z.enum(OWNER_ROLES), ownerRole);
    if (ownerEmployeeId) parseOrThrow(uuidSchema, ownerEmployeeId);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("onboarding_tasks")
      .update({
        owner_role: role,
        owner_employee_id: ownerEmployeeId || null,
      })
      .eq("id", task.taskId)
      .select("id");
    if (error) return sqlFail(error);
    if (!data || data.length === 0) {
      return fail("FORBIDDEN", "You cannot update this task.");
    }

    await writeAudit({
      action: "onboarding.task_reassigned",
      entityType: "onboarding_tasks",
      entityId: task.taskId,
      companyId: task.companyId,
      newValues: {
        title: task.title,
        owner_role: role,
        owner_employee_id: ownerEmployeeId || null,
      },
    });
    revalidatePath(`/onboarding/${task.planId}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Probation
// ---------------------------------------------------------------------------

const startProbationSchema = z.object({
  employee_id: uuidSchema,
  start_date: z.iso.date({ message: "Enter a valid start date" }),
  end_date: z.iso.date({ message: "Enter a valid end date" }),
});

export async function startProbationAction(
  _prev: ActionResult<{ probationId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ probationId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(startProbationSchema, formDataToObject(formData));
    if (input.end_date <= input.start_date) {
      return fail("VALIDATION_ERROR", "Probation must end after it starts.");
    }
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    await requirePermissionInCompany(
      PERMISSIONS.ONBOARDING_MANAGE,
      employee.company_id,
    );

    const { data, error } = await supabase
      .from("probation_periods")
      .insert({
        company_id: employee.company_id,
        employee_id: input.employee_id,
        start_date: input.start_date,
        end_date: input.end_date,
        original_end_date: input.end_date,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error) {
      // A partial unique index allows only one active or extended probation.
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "This employee is already on an open probation period.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "probation.started",
      entityType: "probation_periods",
      entityId: data.id,
      companyId: employee.company_id,
      newValues: {
        employee_id: input.employee_id,
        start_date: input.start_date,
        end_date: input.end_date,
      },
    });
    revalidatePath("/onboarding");
    return ok({ probationId: data.id });
  } catch (err) {
    return toActionResult(err);
  }
}

/** Load a probation record and confirm the caller manages onboarding for it. */
async function requireProbationAccess(
  probationId: string,
): Promise<{ id: string; companyId: string; employeeId: string }> {
  parseOrThrow(uuidSchema, probationId);
  const supabase = await getServerSupabase();
  const { data: probation } = await supabase
    .from("probation_periods")
    .select("id, company_id, employee_id")
    .eq("id", probationId)
    .maybeSingle();
  if (!probation) {
    throw new AppError("NOT_FOUND", "Probation record not found.");
  }
  await requirePermissionInCompany(
    PERMISSIONS.ONBOARDING_MANAGE,
    probation.company_id,
  );
  return {
    id: probation.id,
    companyId: probation.company_id,
    employeeId: probation.employee_id,
  };
}

const objectiveSchema = z.object({
  probation_id: uuidSchema,
  title: z.string().trim().min(3, "Give the objective a title").max(150),
  description: optionalText(500),
  measure: optionalText(300),
  target_date: optionalDate,
  weight: z.preprocess(
    (v) => (v === "" || v === undefined ? 1 : Number(v)),
    z.number().min(0).max(100),
  ),
  sort_order: integer(1, 9999, 100),
});

export async function addProbationObjectiveAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(objectiveSchema, formDataToObject(formData));
    const probation = await requireProbationAccess(input.probation_id);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("probation_objectives")
      .insert({
        probation_id: probation.id,
        title: input.title,
        description: input.description,
        measure: input.measure,
        target_date: input.target_date,
        weight: input.weight,
        sort_order: input.sort_order,
      })
      .select("id")
      .single();
    if (error) return sqlFail(error);

    await writeAudit({
      action: "probation.objective_added",
      entityType: "probation_objectives",
      entityId: data.id,
      companyId: probation.companyId,
      newValues: { probation_id: probation.id, title: input.title },
    });
    revalidatePath(`/onboarding/probation/${probation.id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const OBJECTIVE_OUTCOMES = ["met", "partially_met", "not_met", "withdrawn"] as const;

/**
 * Record the assessment of one objective. Every objective has to leave the
 * `open` state before the database will accept a confirm or fail decision.
 */
export async function assessProbationObjectiveAction(
  objectiveId: string,
  status: string,
  note?: string | null,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, objectiveId);
    const outcome = parseOrThrow(z.enum(OBJECTIVE_OUTCOMES), status);
    const supabase = await getServerSupabase();

    const { data: objective } = await supabase
      .from("probation_objectives")
      .select("id, probation_id, title")
      .eq("id", objectiveId)
      .maybeSingle();
    if (!objective) return fail("NOT_FOUND", "Objective not found.");
    const probation = await requireProbationAccess(objective.probation_id);

    const { data, error } = await supabase
      .from("probation_objectives")
      .update({ status: outcome, assessment_note: note?.trim() || null })
      .eq("id", objectiveId)
      .select("id");
    if (error) return sqlFail(error);
    if (!data || data.length === 0) {
      return fail("FORBIDDEN", "You cannot assess this objective.");
    }

    await writeAudit({
      action: "probation.objective_assessed",
      entityType: "probation_objectives",
      entityId: objectiveId,
      companyId: probation.companyId,
      newValues: { title: objective.title, status: outcome },
      reason: note?.trim() || null,
    });
    revalidatePath(`/onboarding/probation/${probation.id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const checkinSchema = z.object({
  probation_id: uuidSchema,
  checkin_date: z.iso.date({ message: "Enter a valid check-in date" }),
  conducted_by: optionalUuid,
  summary: z.string().trim().min(5, "Summarise what was discussed").max(2000),
  employee_comment: optionalText(2000),
  support_agreed: optionalText(1000),
  concerns_raised: checkbox,
});

export async function recordProbationCheckinAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(checkinSchema, formDataToObject(formData));
    const probation = await requireProbationAccess(input.probation_id);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("probation_checkins")
      .insert({
        probation_id: probation.id,
        checkin_date: input.checkin_date,
        conducted_by: input.conducted_by,
        summary: input.summary,
        employee_comment: input.employee_comment,
        support_agreed: input.support_agreed,
        concerns_raised: input.concerns_raised,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error) return sqlFail(error);

    // The narrative itself stays out of the audit payload; only the fact that a
    // check-in happened, and whether concerns were raised, is recorded.
    await writeAudit({
      action: "probation.checkin_recorded",
      entityType: "probation_checkins",
      entityId: data.id,
      companyId: probation.companyId,
      newValues: {
        probation_id: probation.id,
        checkin_date: input.checkin_date,
        concerns_raised: input.concerns_raised,
      },
    });
    revalidatePath(`/onboarding/probation/${probation.id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Confirm, extend or fail a probation. The database owns the preconditions —
 * every objective assessed, reasoning of at least ten characters, and an
 * extension date later than the current end — and its messages are returned
 * unchanged. Failing a probation does not end employment: that is a separate
 * process with its own approvals.
 *
 * The RPC writes its own audit entry in the same transaction, so this action
 * does not add a second one.
 */
export async function decideProbationAction(
  probationId: string,
  action: "confirm" | "extend" | "terminate",
  note: string,
  newEnd?: string | null,
): Promise<ActionResult<{ status: string }>> {
  try {
    const probation = await requireProbationAccess(probationId);
    if (newEnd) parseOrThrow(z.iso.date({ message: "Enter a valid date" }), newEnd);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase.rpc("decide_probation", {
      p_probation: probation.id,
      p_action: action,
      p_note: note,
      p_new_end: newEnd || undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/onboarding/probation/${probation.id}`);
    revalidatePath("/onboarding");
    return ok({ status: (data as string | null) ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}
