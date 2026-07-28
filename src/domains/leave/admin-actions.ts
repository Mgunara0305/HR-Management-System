"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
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
import { employeeDisplayName } from "@/domains/employees/queries";

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", "You are not permitted to do that.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

const optionalNumber = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(0).max(max).nullable(),
  );

const optionalInt = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(0).max(max).nullable(),
  );

const checkbox = z.preprocess((v) => v === "on", z.boolean());

const ruleSchema = z.object({
  policy_id: uuidSchema,
  effective_from: z.iso.date({ message: "Enter a valid effective date" }),
  accrual_frequency: z.enum(["monthly", "annual", "none"]),
  accrual_amount: z.preprocess(
    (v) => (v === "" || v === undefined ? 0 : Number(v)),
    z.number().min(0).max(365),
  ),
  annual_entitlement_days: optionalNumber(365),
  max_balance_days: optionalNumber(999),
  notice_days: z.preprocess(
    (v) => (v === "" || v === undefined ? 0 : Number(v)),
    z.number().int().min(0).max(365),
  ),
  min_request_days: z.preprocess(
    (v) => (v === "" || v === undefined ? 0.5 : Number(v)),
    z.number().min(0).max(365),
  ),
  max_request_days: optionalNumber(365),
  allow_half_day: checkbox,
  reserve_on_pending: checkbox,
  carry_forward_max_days: z.preprocess(
    (v) => (v === "" || v === undefined ? 0 : Number(v)),
    z.number().min(0).max(365),
  ),
  carry_forward_expiry_months: optionalInt(60),
  document_required: checkbox,
  hr_verification_required: checkbox,
});

/**
 * Insert a new effective-dated rule version for a policy and close the
 * previous open version (effective_to = day before), mirroring the
 * effective-dating pattern used by system settings.
 */
export async function createPolicyRuleAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(ruleSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: policy } = await supabase
      .from("leave_policies")
      .select("id, company_id, name")
      .eq("id", input.policy_id)
      .single();
    if (!policy) return fail("NOT_FOUND", "Leave policy not found.");

    const ctx = policy.company_id
      ? await requirePermissionInCompany(
          PERMISSIONS.LEAVE_CONFIGURE,
          policy.company_id,
        )
      : await requirePermission(PERMISSIONS.LEAVE_CONFIGURE);

    // The currently open rule version, if any.
    const { data: openRules } = await supabase
      .from("leave_policy_rules")
      .select("id, effective_from")
      .eq("policy_id", input.policy_id)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    const openRule = openRules?.[0];

    const { data: created, error } = await supabase
      .from("leave_policy_rules")
      .insert({
        policy_id: input.policy_id,
        effective_from: input.effective_from,
        accrual_frequency: input.accrual_frequency,
        accrual_amount: input.accrual_amount,
        annual_entitlement_days: input.annual_entitlement_days,
        max_balance_days: input.max_balance_days,
        notice_days: input.notice_days,
        min_request_days: input.min_request_days,
        max_request_days: input.max_request_days,
        allow_half_day: input.allow_half_day,
        reserve_on_pending: input.reserve_on_pending,
        carry_forward_max_days: input.carry_forward_max_days,
        carry_forward_expiry_months: input.carry_forward_expiry_months,
        document_required: input.document_required,
        hr_verification_required: input.hr_verification_required,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    // Close the superseded version the day before the new one starts.
    if (openRule && openRule.effective_from < input.effective_from) {
      const dayBefore = new Date(input.effective_from);
      dayBefore.setDate(dayBefore.getDate() - 1);
      await supabase
        .from("leave_policy_rules")
        .update({ effective_to: dayBefore.toISOString().slice(0, 10) })
        .eq("id", openRule.id);
    }

    await writeAudit({
      action: "leave.rule_created",
      entityType: "leave_policy_rules",
      entityId: created.id,
      companyId: policy.company_id,
      newValues: {
        policy: policy.name,
        effective_from: input.effective_from,
        accrual_frequency: input.accrual_frequency,
        accrual_amount: input.accrual_amount,
        carry_forward_max_days: input.carry_forward_max_days,
      },
    });

    revalidatePath("/leave/admin");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export type ReconciliationRow = {
  employeeName: string;
  leaveTypeName: string;
  yearLabel: string;
  projected: number;
  ledger: number;
  difference: number;
};

/**
 * Run the ledger-vs-projection reconciliation for one company and return
 * any discrepancies with display names resolved.
 */
export async function runLeaveReconciliationAction(
  companyId: string,
): Promise<ActionResult<{ rows: ReconciliationRow[] }>> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_ADMIN);
    parseOrThrow(uuidSchema, companyId);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase.rpc("reconcile_leave_balances", {
      p_company: companyId,
    });
    if (error) return sqlFail(error);

    const discrepancies = data ?? [];
    if (discrepancies.length === 0) return ok({ rows: [] });

    const employeeIds = [...new Set(discrepancies.map((d) => d.employee_id))];
    const typeIds = [...new Set(discrepancies.map((d) => d.leave_type_id))];
    const yearIds = [...new Set(discrepancies.map((d) => d.leave_year_id))];

    const [{ data: employees }, { data: types }, { data: years }] =
      await Promise.all([
        supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", employeeIds),
        supabase.from("leave_types").select("id, name").in("id", typeIds),
        supabase.from("leave_years").select("id, label").in("id", yearIds),
      ]);

    const employeeById = new Map((employees ?? []).map((e) => [e.id, e]));
    const typeById = new Map((types ?? []).map((t) => [t.id, t.name]));
    const yearById = new Map((years ?? []).map((y) => [y.id, y.label]));

    const rows: ReconciliationRow[] = discrepancies.map((d) => {
      const employee = employeeById.get(d.employee_id);
      return {
        employeeName: employee
          ? employeeDisplayName(employee)
          : "Unknown employee",
        leaveTypeName: typeById.get(d.leave_type_id) ?? "Unknown type",
        yearLabel: yearById.get(d.leave_year_id) ?? "—",
        projected: Number(d.projected),
        ledger: Number(d.ledger_sum),
        difference: Number(d.difference),
      };
    });

    return ok({ rows });
  } catch (err) {
    return toActionResult(err);
  }
}
