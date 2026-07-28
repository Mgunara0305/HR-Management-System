"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, type AccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import { getGrievancesSupabase } from "@/domains/grievances/database";

/**
 * Grievance server actions.
 *
 * Every write goes through the signed-in user's client, so row level security
 * has the final say: a grievance is reachable by the person who raised it, the
 * handler and grievance permission holders, and by nobody else. In particular
 * the person a grievance is *about* has no access, and nothing in this module
 * creates a path to one.
 *
 * The database also refuses a handler who is the subject of the grievance, and
 * a handler who is the person who raised it. Those refusals are surfaced to the
 * user in the words the database used rather than being second-guessed here.
 */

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

/**
 * Mirror the update policy on `grievances`: either grievances.handle or
 * grievances.manage, in the company the grievance belongs to. Checking both
 * keeps the UI's answer identical to the database's.
 */
async function requireGrievanceHandler(companyId: string): Promise<AccessContext> {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();
  const [{ data: canHandle }, { data: canManage }] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.GRIEVANCES_HANDLE,
      target_company: companyId,
    }),
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.GRIEVANCES_MANAGE,
      target_company: companyId,
    }),
  ]);
  if (!canHandle && !canManage) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to handle grievances for this company.",
    );
  }
  return ctx;
}

function revalidateGrievance(grievanceId: string): void {
  revalidatePath("/relations/grievances");
  revalidatePath(`/relations/grievances/${grievanceId}`);
  revalidatePath("/my/concerns");
}

/** Load the grievance the caller is allowed to see, or fail. */
async function loadGrievance(grievanceId: string) {
  const supabase = await getGrievancesSupabase();
  const { data } = await supabase
    .from("grievances")
    .select("id, company_id, reference, stage, status, raised_by_employee_id")
    .eq("id", grievanceId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Raising a grievance
// ---------------------------------------------------------------------------

const raiseSchema = z.object({
  category: z.enum([
    "management",
    "colleague",
    "harassment",
    "discrimination",
    "bullying",
    "pay",
    "conditions",
    "safety",
    "workload",
    "other",
  ]),
  summary: z
    .string()
    .trim()
    .min(10, "Describe the problem in at least a sentence.")
    .max(300, "Keep the summary to 300 characters; use the detail box below."),
  detail: z
    .string()
    .trim()
    .max(8000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  desired_outcome: z
    .string()
    .trim()
    .max(2000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  about_department_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

/**
 * Raise a grievance about your own treatment at work.
 *
 * No permission gate: every employee can raise a grievance, and the insert
 * policy only accepts a row whose `raised_by_employee_id` is the caller's own
 * employee record. The employee record is read from the database rather than
 * taken from the form, so the raiser cannot be forged.
 */
export async function raiseGrievanceAction(
  _prev: ActionResult<{ grievanceId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ grievanceId: string }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(raiseSchema, formDataToObject(formData));
    if (input.about_department_id) {
      parseOrThrow(uuidSchema, input.about_department_id);
    }

    const supabase = await getGrievancesSupabase();
    const { data: employeeId } = await supabase.rpc("current_employee_id");
    if (!employeeId) {
      return fail(
        "NOT_FOUND",
        "No employee record is linked to your account, so a grievance cannot be raised against your name. Contact HR.",
      );
    }

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .maybeSingle();
    if (!employee) {
      return fail("NOT_FOUND", "Your employee record could not be read.");
    }

    // A quotable reference. The sequence is atomic in the database; if it is
    // unavailable the grievance is still recorded, because the reference is
    // optional and losing it must not lose the complaint.
    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: employee.company_id,
      p_entity: "grievance",
    });
    const reference = allocated
      ? `GR-${new Date().getFullYear()}-${allocated}`
      : null;

    const grievanceId = crypto.randomUUID();
    const { error } = await supabase.from("grievances").insert({
      id: grievanceId,
      company_id: employee.company_id,
      reference,
      raised_by_employee_id: employee.id,
      category: input.category,
      about_department_id: input.about_department_id ?? null,
      summary: input.summary,
      detail: input.detail ?? null,
      desired_outcome: input.desired_outcome ?? null,
      stage: "informal",
      status: "open",
    });
    if (error) return sqlFail(error);

    // The narrative stays in the grievance itself; the audit entry records only
    // that one was raised.
    await writeAudit({
      action: "grievance.raised",
      entityType: "grievances",
      entityId: grievanceId,
      companyId: employee.company_id,
      newValues: { reference, category: input.category },
    });

    revalidateGrievance(grievanceId);
    return ok({ grievanceId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Handling
// ---------------------------------------------------------------------------

export async function acknowledgeGrievanceAction(
  grievanceId: string,
  targetResolutionDate?: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, grievanceId);
    const grievance = await loadGrievance(grievanceId);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const target = targetResolutionDate?.trim();
    if (target) parseOrThrow(z.iso.date(), target);

    const supabase = await getGrievancesSupabase();
    const { error } = await supabase
      .from("grievances")
      .update({
        status: "acknowledged",
        acknowledged_at: new Date().toISOString(),
        target_resolution_date: target ? target : undefined,
        updated_by: ctx.userId,
      })
      .eq("id", grievanceId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "grievance.acknowledged",
      entityType: "grievances",
      entityId: grievanceId,
      companyId: grievance.company_id,
      newValues: { target_resolution_date: target ?? null },
    });
    revalidateGrievance(grievanceId);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const assignHandlerSchema = z.object({
  grievance_id: uuidSchema,
  handler_employee_id: uuidSchema,
  target_resolution_date: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

/**
 * Assign the person who will handle the grievance.
 *
 * The database refuses a handler who is the subject of the grievance, and a
 * handler who is the person who raised it. Both refusals come back as raised
 * exceptions and are shown to the user unchanged.
 */
export async function assignGrievanceHandlerAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(assignHandlerSchema, formDataToObject(formData));
    if (input.target_resolution_date) {
      parseOrThrow(z.iso.date(), input.target_resolution_date);
    }
    const grievance = await loadGrievance(input.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const supabase = await getGrievancesSupabase();
    const { error } = await supabase
      .from("grievances")
      .update({
        handler_employee_id: input.handler_employee_id,
        target_resolution_date: input.target_resolution_date ?? undefined,
        status:
          grievance.status === "open" || grievance.status === "acknowledged"
            ? "under_investigation"
            : undefined,
        updated_by: ctx.userId,
      })
      .eq("id", input.grievance_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "grievance.handler_assigned",
      entityType: "grievances",
      entityId: input.grievance_id,
      companyId: grievance.company_id,
      newValues: { handler_employee_id: input.handler_employee_id },
    });
    revalidateGrievance(input.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const meetingSchema = z.object({
  grievance_id: uuidSchema,
  held_at: z.string().trim().min(1, "Give the date and time of the meeting."),
  location: z
    .string()
    .trim()
    .max(200)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  chair_employee_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  companion_offered: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
  companion_name: z
    .string()
    .trim()
    .max(150)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  employee_attended: z.enum(["yes", "no", "unknown"]).default("unknown"),
  notes: z
    .string()
    .trim()
    .max(8000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
});

/** Record a grievance meeting. Meetings are numbered in the order they happen. */
export async function recordGrievanceMeetingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(meetingSchema, formDataToObject(formData));
    if (input.chair_employee_id) parseOrThrow(uuidSchema, input.chair_employee_id);
    const heldAt = new Date(input.held_at);
    if (Number.isNaN(heldAt.getTime())) {
      return fail("VALIDATION_ERROR", "Give a valid date and time for the meeting.");
    }

    const grievance = await loadGrievance(input.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const supabase = await getGrievancesSupabase();
    const { data: existing } = await supabase
      .from("grievance_meetings")
      .select("meeting_number")
      .eq("grievance_id", input.grievance_id)
      .order("meeting_number", { ascending: false })
      .limit(1);
    const meetingNumber = (existing?.[0]?.meeting_number ?? 0) + 1;

    const { error } = await supabase.from("grievance_meetings").insert({
      grievance_id: input.grievance_id,
      meeting_number: meetingNumber,
      held_at: heldAt.toISOString(),
      location: input.location ?? null,
      chair_employee_id: input.chair_employee_id ?? null,
      companion_offered: input.companion_offered,
      companion_name: input.companion_name ?? null,
      employee_attended:
        input.employee_attended === "unknown"
          ? null
          : input.employee_attended === "yes",
      notes: input.notes ?? null,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // Only move the grievance forward; never drag a decided one back.
    if (["open", "acknowledged", "under_investigation"].includes(grievance.status)) {
      await supabase
        .from("grievances")
        .update({ status: "meeting_held", updated_by: ctx.userId })
        .eq("id", input.grievance_id);
    }

    await writeAudit({
      action: "grievance.meeting_recorded",
      entityType: "grievance_meetings",
      entityId: input.grievance_id,
      companyId: grievance.company_id,
      newValues: { meeting_number: meetingNumber, held_at: heldAt.toISOString() },
    });
    revalidateGrievance(input.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const actionSchema = z.object({
  grievance_id: uuidSchema,
  action: z
    .string()
    .trim()
    .min(5, "Say what will actually be done.")
    .max(500),
  owner_employee_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  due_date: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

export async function addGrievanceActionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(actionSchema, formDataToObject(formData));
    if (input.owner_employee_id) parseOrThrow(uuidSchema, input.owner_employee_id);
    if (input.due_date) parseOrThrow(z.iso.date(), input.due_date);

    const grievance = await loadGrievance(input.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const supabase = await getGrievancesSupabase();
    const { error } = await supabase.from("grievance_actions").insert({
      grievance_id: input.grievance_id,
      action: input.action,
      owner_employee_id: input.owner_employee_id ?? null,
      due_date: input.due_date ?? null,
      status: "open",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "grievance.action_added",
      entityType: "grievance_actions",
      entityId: input.grievance_id,
      companyId: grievance.company_id,
      newValues: { due_date: input.due_date ?? null },
    });
    revalidateGrievance(input.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function completeGrievanceActionAction(
  actionId: string,
  note?: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, actionId);
    const supabase = await getGrievancesSupabase();
    const { data: row } = await supabase
      .from("grievance_actions")
      .select("id, grievance_id, status")
      .eq("id", actionId)
      .maybeSingle();
    if (!row) return fail("NOT_FOUND", "Action not found.");
    if (row.status === "completed") {
      return fail("CONFLICT", "That action is already completed.");
    }

    const grievance = await loadGrievance(row.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    await requireGrievanceHandler(grievance.company_id);

    const trimmed = note?.trim();
    const { error } = await supabase
      .from("grievance_actions")
      .update({
        status: "completed",
        completed_on: new Date().toISOString().slice(0, 10),
        note: trimmed ? trimmed : undefined,
      })
      .eq("id", actionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "grievance.action_completed",
      entityType: "grievance_actions",
      entityId: actionId,
      companyId: grievance.company_id,
      newValues: { grievance_id: row.grievance_id },
    });
    revalidateGrievance(row.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const outcomeSchema = z.object({
  grievance_id: uuidSchema,
  decision: z.enum(["resolved", "not_upheld", "withdrawn"]),
  outcome: z
    .string()
    .trim()
    .min(5, "Say what the outcome is.")
    .max(300),
  outcome_reason: z
    .string()
    .trim()
    .min(10, "Give the reasoning the employee will be told.")
    .max(8000),
  employee_satisfied: z.enum(["yes", "no", "unknown"]).default("unknown"),
});

/**
 * Record the outcome and whether the employee accepted it. The stage closes;
 * an unsatisfied employee can still be escalated to the appeal stage, which
 * keeps this decision on the record as the one being appealed.
 */
export async function recordGrievanceOutcomeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(outcomeSchema, formDataToObject(formData));
    const grievance = await loadGrievance(input.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const supabase = await getGrievancesSupabase();
    const { error } = await supabase
      .from("grievances")
      .update({
        status: input.decision,
        stage: "closed",
        outcome: input.outcome,
        outcome_reason: input.outcome_reason,
        employee_satisfied:
          input.employee_satisfied === "unknown"
            ? null
            : input.employee_satisfied === "yes",
        resolved_at: new Date().toISOString(),
        resolved_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .eq("id", input.grievance_id);
    if (error) return sqlFail(error);

    // The reasoning itself stays on the grievance; the audit entry records the
    // decision only.
    await writeAudit({
      action: "grievance.outcome_recorded",
      entityType: "grievances",
      entityId: input.grievance_id,
      companyId: grievance.company_id,
      newValues: {
        decision: input.decision,
        employee_satisfied: input.employee_satisfied,
      },
    });
    revalidateGrievance(input.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const escalateSchema = z.object({
  grievance_id: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(10, "Record the grounds for the appeal.")
    .max(2000),
  target_resolution_date: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

/**
 * Move the grievance to the appeal stage. The grounds are kept on the record as
 * an open action — "hear the appeal" is real work with a due date — rather than
 * overwriting the decision being appealed.
 */
export async function escalateGrievanceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(escalateSchema, formDataToObject(formData));
    if (input.target_resolution_date) {
      parseOrThrow(z.iso.date(), input.target_resolution_date);
    }
    const grievance = await loadGrievance(input.grievance_id);
    if (!grievance) return fail("NOT_FOUND", "Grievance not found.");
    if (grievance.stage === "appeal") {
      return fail("CONFLICT", "This grievance is already at the appeal stage.");
    }
    const ctx = await requireGrievanceHandler(grievance.company_id);

    const supabase = await getGrievancesSupabase();
    const { error } = await supabase
      .from("grievances")
      .update({
        stage: "appeal",
        status: "escalated",
        target_resolution_date: input.target_resolution_date ?? undefined,
        updated_by: ctx.userId,
      })
      .eq("id", input.grievance_id);
    if (error) return sqlFail(error);

    const { error: actionError } = await supabase.from("grievance_actions").insert({
      grievance_id: input.grievance_id,
      action: "Hear the appeal",
      due_date: input.target_resolution_date ?? null,
      note: input.reason,
      status: "open",
      created_by: ctx.userId,
    });
    if (actionError) return sqlFail(actionError);

    await writeAudit({
      action: "grievance.escalated",
      entityType: "grievances",
      entityId: input.grievance_id,
      companyId: grievance.company_id,
      newValues: { stage: "appeal" },
      reason: input.reason,
    });
    revalidateGrievance(input.grievance_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
