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
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  formDataToObject,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", "You are not permitted to do that.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "An identical live request already exists for that period.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

const submitSchema = z.object({
  employee_id: uuidSchema,
  leave_type_id: uuidSchema,
  start_date: z.iso.date({ message: "Enter a valid start date" }),
  end_date: z.iso.date({ message: "Enter a valid end date" }),
  start_half: z.enum(["full", "pm"]).default("full"),
  end_half: z.enum(["full", "am"]).default("full"),
  hours: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().positive().max(24).nullable(),
  ),
  reason: z.string().trim().max(500).transform((v) => (v === "" ? null : v)).nullable(),
  document_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  request_id: uuidSchema, // pre-generated client-side: retry-safe
});

export async function submitLeaveRequestAction(
  _prev: ActionResult<{ total: number }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ total: number }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(submitSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data, error } = await supabase.rpc("submit_leave_request", {
      p_request_id: input.request_id,
      p_employee: input.employee_id,
      p_leave_type: input.leave_type_id,
      p_start: input.start_date,
      p_end: input.end_date,
      p_start_half: input.start_half,
      p_end_half: input.end_half,
      p_hours: input.hours ?? undefined,
      p_reason: input.reason ?? undefined,
      p_document: input.document_id ?? undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath("/leave");
    revalidatePath("/approvals");
    const total = (data as { total?: number } | null)?.total ?? 0;
    return ok({ total });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideLeaveRequestAction(
  requestId: string,
  action: "approve" | "reject" | "return",
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, requestId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("decide_leave_request", {
      p_request: requestId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/approvals");
    revalidatePath("/leave");
    return ok({ status: data ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function requestLeaveCancellationAction(
  requestId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, requestId);
    if (!reason || reason.trim().length < 3) {
      return fail("VALIDATION_ERROR", "Give a short cancellation reason.");
    }
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("request_leave_cancellation", {
      p_request: requestId,
      p_reason: reason.trim(),
    });
    if (error) return sqlFail(error);
    revalidatePath("/leave");
    revalidatePath("/approvals");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideLeaveCancellationAction(
  cancellationId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, cancellationId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_leave_cancellation", {
      p_cancellation: cancellationId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/approvals");
    revalidatePath("/leave");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const adjustmentSchema = z.object({
  employee_id: uuidSchema,
  leave_type_id: uuidSchema,
  kind: z.enum(["manual_credit", "manual_debit", "opening_balance", "encashment",
                "termination_adjustment"]),
  amount: z.preprocess((v) => Number(v), z.number().positive().max(365)),
  effective_date: z.iso.date(),
  reason: z.string().trim().min(5, "A reason is required for every adjustment").max(500),
});

export async function createLeaveAdjustmentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(adjustmentSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("company_id")
      .eq("id", input.employee_id)
      .single();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    await requirePermissionInCompany(PERMISSIONS.LEAVE_ADJUST, employee.company_id);

    const { error } = await supabase.from("leave_adjustments").insert({
      company_id: employee.company_id,
      employee_id: input.employee_id,
      leave_type_id: input.leave_type_id,
      kind: input.kind,
      amount: input.amount,
      effective_date: input.effective_date,
      reason: input.reason,
      requested_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "leave.adjustment_requested",
      entityType: "leave_adjustments",
      companyId: employee.company_id,
      newValues: { kind: input.kind, amount: input.amount },
      reason: input.reason,
    });
    revalidatePath("/leave/admin");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideLeaveAdjustmentAction(
  adjustmentId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, adjustmentId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_leave_adjustment", {
      p_adjustment: adjustmentId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/leave/admin");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function runAccrualAction(
  period: string, // YYYY-MM-DD inside the month
  dryRun: boolean,
): Promise<ActionResult<{ processed: number; skipped: number }>> {
  try {
    const ctx = await requirePermission(PERMISSIONS.LEAVE_ADMIN);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("run_leave_accrual", {
      p_period: period,
      p_dry_run: dryRun,
    });
    if (error) return sqlFail(error);
    const result = data as { processed?: number; skipped?: number } | null;

    if (!dryRun) {
      await writeAudit({
        action: "leave.accrual_run",
        entityType: "leave_ledger",
        newValues: { period, processed: result?.processed ?? 0 },
      });
      await supabase.from("job_runs").insert({
        job_key: "leave.monthly_accrual",
        logical_key: `manual:${period}:${ctx.userId}:${Date.now()}`,
        status: "succeeded",
        finished_at: new Date().toISOString(),
        detail: result ?? {},
      });
    }
    revalidatePath("/leave/admin");
    return ok({ processed: result?.processed ?? 0, skipped: result?.skipped ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function runCarryForwardAction(
  fromYearId: string,
  dryRun: boolean,
): Promise<ActionResult<{ processed: number; skipped: number }>> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_ADMIN);
    parseOrThrow(uuidSchema, fromYearId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("run_leave_carry_forward", {
      p_from_year: fromYearId,
      p_dry_run: dryRun,
    });
    if (error) return sqlFail(error);
    const result = data as { processed?: number; skipped?: number } | null;
    if (!dryRun) {
      await writeAudit({
        action: "leave.carry_forward_run",
        entityType: "leave_ledger",
        newValues: { fromYearId, processed: result?.processed ?? 0 },
      });
    }
    revalidatePath("/leave/admin");
    return ok({ processed: result?.processed ?? 0, skipped: result?.skipped ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}
