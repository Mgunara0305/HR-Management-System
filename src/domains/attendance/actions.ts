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
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import type { Json } from "@/lib/database/types";

function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") return fail("FORBIDDEN", "You are not permitted to do that.");
  if (error?.code === "23505") return fail("CONFLICT", "That entry already exists.");
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

/** Self check-in / check-out (attendance.self). */
export async function clockAction(
  kind: "in" | "out" | "break_start" | "break_end",
): Promise<ActionResult> {
  try {
    const supabase = await getServerSupabase();
    const { data: employeeId } = await supabase.rpc("current_employee_id");
    if (!employeeId) {
      return fail("NOT_FOUND", "No employee record is linked to your account.");
    }
    const { error } = await supabase.rpc("record_clock_event", {
      p_employee: employeeId,
      p_kind: kind,
      p_source: "self",
    });
    if (error) return sqlFail(error);
    revalidatePath("/attendance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Manual clock entry by supervisor / HR. */
export async function recordClockAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(
      z.object({
        employee_id: uuidSchema,
        kind: z.enum(["in", "out", "break_start", "break_end"]),
        event_time: z.string().min(10),
        note: z.string().trim().max(300).optional(),
      }),
      formDataToObject(formData),
    );
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("record_clock_event", {
      p_employee: input.employee_id,
      p_kind: input.kind,
      p_event_time: new Date(input.event_time).toISOString(),
      p_source: "supervisor",
      p_note: input.note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/attendance/admin");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const correctionSchema = z.object({
  record_id: uuidSchema,
  clock_in: z.string().optional(),
  clock_out: z.string().optional(),
  status: z.string().optional(),
  reason: z.string().trim().min(5, "Explain what was wrong").max(500),
  document_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
});

export async function requestAttendanceCorrectionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(correctionSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: record } = await supabase
      .from("attendance_records")
      .select("id, company_id, clock_in, clock_out, status, shift_template_id")
      .eq("id", input.record_id)
      .single();
    if (!record) return fail("NOT_FOUND", "Attendance record not found.");

    const requested: Record<string, Json> = {};
    if (input.clock_in) requested.clock_in = new Date(input.clock_in).toISOString();
    if (input.clock_out) requested.clock_out = new Date(input.clock_out).toISOString();
    if (input.status) requested.status = input.status;
    if (Object.keys(requested).length === 0) {
      return fail("VALIDATION_ERROR", "Provide at least one corrected value.");
    }

    const { error } = await supabase.from("attendance_corrections").insert({
      record_id: record.id,
      company_id: record.company_id,
      original: {
        clock_in: record.clock_in,
        clock_out: record.clock_out,
        status: record.status,
      },
      requested,
      reason: input.reason,
      document_id: input.document_id,
      requested_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await supabase
      .from("attendance_records")
      .update({ correction_status: "pending" })
      .eq("id", record.id);

    revalidatePath("/attendance");
    revalidatePath("/approvals");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideAttendanceCorrectionAction(
  correctionId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, correctionId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_attendance_correction", {
      p_correction: correctionId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/approvals");
    revalidatePath("/attendance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const explanationSchema = z.object({
  absence_id: uuidSchema,
  explanation: z.string().trim().min(5, "Explain the absence").max(1000),
  category: z.enum(["sick","family","personal","transport","leave_related","other"]),
  document_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
});

export async function explainAbsenceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(explanationSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { error } = await supabase.from("absence_explanations").insert({
      absence_id: input.absence_id,
      explanation: input.explanation,
      document_id: input.document_id,
      submitted_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // Move the absence into review; category from the employee's account.
    const { data: absence } = await supabase
      .from("absence_records")
      .select("id, company_id, employee_id")
      .eq("id", input.absence_id)
      .single();

    await supabase
      .from("absence_records")
      .update({ status: "manager_review", category: input.category })
      .eq("id", input.absence_id);

    if (absence) {
      await writeAudit({
        action: "absence.explained",
        entityType: "absence_records",
        entityId: absence.id,
        companyId: absence.company_id,
      });
    }
    revalidatePath("/attendance");
    revalidatePath("/approvals");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const reviewSchema = z.object({
  absence_id: uuidSchema,
  outcome: z.enum(["authorised","unauthorised","leave_converted",
                   "attendance_corrected","unresolved","hr_review"]),
  comment: z.string().trim().max(500).optional(),
  payroll_impact: z.preprocess((v) => v === "on", z.boolean()),
  disciplinary_flag: z.preprocess((v) => v === "on", z.boolean()),
});

export async function reviewAbsenceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(reviewSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: absence } = await supabase
      .from("absence_records")
      .select("id, company_id, employee_id, status")
      .eq("id", input.absence_id)
      .single();
    if (!absence) return fail("NOT_FOUND", "Absence not found.");

    // Payroll-impact and disciplinary flags are HR-only decisions.
    const isHr = ctx.permissions.has(PERMISSIONS.ATTENDANCE_ADMIN);
    if ((input.payroll_impact || input.disciplinary_flag) && !isHr) {
      return fail(
        "FORBIDDEN",
        "Only attendance administrators may set payroll or disciplinary flags.",
      );
    }

    const isManagerComment = !isHr;
    const { error } = await supabase
      .from("absence_records")
      .update({
        status: input.outcome,
        ...(isManagerComment
          ? { manager_comment: input.comment ?? null }
          : { hr_comment: input.comment ?? null }),
        payroll_impact: input.payroll_impact,
        disciplinary_flag: input.disciplinary_flag,
      })
      .eq("id", input.absence_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "absence.reviewed",
      entityType: "absence_records",
      entityId: absence.id,
      companyId: absence.company_id,
      previousValues: { status: absence.status },
      newValues: {
        status: input.outcome,
        payroll_impact: input.payroll_impact,
        disciplinary_flag: input.disciplinary_flag,
      },
      reason: input.comment ?? null,
    });
    revalidatePath("/approvals");
    revalidatePath("/attendance/admin");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const overtimeSchema = z.object({
  employee_id: uuidSchema,
  overtime_type_id: uuidSchema,
  work_date: z.iso.date(),
  planned_minutes: z.preprocess((v) => Number(v), z.number().int().min(15).max(720)),
  reason: z.string().trim().min(5, "Give a reason").max(500),
});

export async function submitOvertimeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(overtimeSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("company_id")
      .eq("id", input.employee_id)
      .single();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");

    const { error } = await supabase.from("overtime_requests").insert({
      company_id: employee.company_id,
      employee_id: input.employee_id,
      overtime_type_id: input.overtime_type_id,
      work_date: input.work_date,
      planned_minutes: input.planned_minutes,
      reason: input.reason,
      requested_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    revalidatePath("/attendance/overtime");
    revalidatePath("/approvals");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideOvertimeAction(
  requestId: string,
  action: "approve" | "reject",
  convertToToil: boolean,
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, requestId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_overtime_request", {
      p_request: requestId,
      p_action: action,
      p_convert_to_toil: convertToToil,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/approvals");
    revalidatePath("/attendance/overtime");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const swapSchema = z.object({
  assignment_id: uuidSchema,
  target_employee: uuidSchema,
  reason: z.string().trim().max(300).optional(),
});

export async function requestShiftSwapAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(swapSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: me } = await supabase.rpc("current_employee_id");
    if (!me) return fail("NOT_FOUND", "No employee record is linked to your account.");

    const { data: assignment } = await supabase
      .from("roster_assignments")
      .select("id, employee_id, roster_id, rosters(company_id)")
      .eq("id", input.assignment_id)
      .single();
    if (!assignment || assignment.employee_id !== me) {
      return fail("FORBIDDEN", "You can only swap your own shifts.");
    }

    const companyId = (assignment.rosters as { company_id: string } | null)?.company_id;
    if (!companyId) return fail("NOT_FOUND", "Roster not found.");

    const { error } = await supabase.from("shift_swap_requests").insert({
      company_id: companyId,
      assignment_id: input.assignment_id,
      requested_by_employee: me,
      target_employee: input.target_employee,
      reason: input.reason ?? null,
    });
    if (error) return sqlFail(error);

    revalidatePath("/attendance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideShiftSwapAction(
  swapId: string,
  action: "accept" | "cancel" | "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, swapId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_shift_swap", {
      p_swap: swapId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/attendance");
    revalidatePath("/approvals");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function runAbsenceDetectionAction(
  date: string,
): Promise<ActionResult<{ created: number }>> {
  try {
    const ctx = await requirePermission(PERMISSIONS.ATTENDANCE_ADMIN);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("detect_absences", { p_date: date });
    if (error) return sqlFail(error);
    const created = (data as { absences_created?: number } | null)?.absences_created ?? 0;
    await supabase.from("job_runs").insert({
      job_key: "attendance.detect_absences",
      logical_key: `manual:${date}:${ctx.userId}:${Date.now()}`,
      status: "succeeded",
      finished_at: new Date().toISOString(),
      detail: { date, created },
    });
    revalidatePath("/attendance/admin");
    return ok({ created });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function finaliseAttendanceAction(
  date: string,
): Promise<ActionResult<{ finalised: number }>> {
  try {
    await requirePermission(PERMISSIONS.ATTENDANCE_ADMIN);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("finalise_attendance", { p_date: date });
    if (error) return sqlFail(error);
    const finalised = (data as { finalised?: number } | null)?.finalised ?? 0;
    await writeAudit({
      action: "attendance.finalised",
      entityType: "attendance_records",
      newValues: { date, finalised },
    });
    revalidatePath("/attendance/admin");
    return ok({ finalised });
  } catch (err) {
    return toActionResult(err);
  }
}

/** HR roster helpers used by the roster builder UI. */
export async function publishRosterAction(rosterId: string): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, rosterId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("publish_roster", { p_roster: rosterId });
    if (error) return sqlFail(error);
    revalidatePath("/attendance/rosters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const rosterSchema = z.object({
  company_id: uuidSchema,
  department_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  name: z.string().trim().min(2).max(120),
  period_start: z.iso.date(),
  period_end: z.iso.date(),
});

export async function createRosterAction(
  _prev: ActionResult<{ rosterId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ rosterId: string }>> {
  try {
    const input = parseOrThrow(rosterSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.ROSTERS_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const rosterId = crypto.randomUUID();
    const { error } = await supabase.from("rosters").insert({
      id: rosterId,
      company_id: input.company_id,
      department_id: input.department_id,
      name: input.name,
      period_start: input.period_start,
      period_end: input.period_end,
    });
    if (error) return sqlFail(error);
    revalidatePath("/attendance/rosters");
    return ok({ rosterId });
  } catch (err) {
    return toActionResult(err);
  }
}

const assignSchema = z.object({
  roster_id: uuidSchema,
  employee_id: uuidSchema,
  work_date: z.iso.date(),
  shift_template_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
});

export async function assignShiftAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(assignSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    // Leave conflict guard at assignment time (publication re-checks).
    const { data: onLeave } = await supabase
      .from("leave_request_days")
      .select("request_id, leave_requests!inner(employee_id, status)")
      .eq("day", input.work_date)
      .eq("chargeable", true)
      .eq("leave_requests.employee_id", input.employee_id)
      .eq("leave_requests.status", "approved")
      .limit(1);
    if ((onLeave ?? []).length > 0 && input.shift_template_id) {
      return fail("CONFLICT", "The employee is on approved leave that day.");
    }

    const { error } = await supabase.from("roster_assignments").insert({
      roster_id: input.roster_id,
      employee_id: input.employee_id,
      work_date: input.work_date,
      shift_template_id: input.shift_template_id,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "The employee already has a shift on that day.");
      }
      return sqlFail(error);
    }
    revalidatePath("/attendance/rosters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
