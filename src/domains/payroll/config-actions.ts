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

/**
 * Payroll configuration writes that have no SQL entry point of their own:
 * groups, periods, earning/deduction catalogues, tax bands, exchange rates,
 * loan types, and salary-advance decisions. Statutory rule *versions* are
 * created by createStatutoryRuleAction in ./actions.ts — this file only edits
 * the bands hanging off a version.
 */

const CONFIG_PATH = "/payroll/configuration";
const LOANS_PATH = "/payroll/loans";

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", error.message?.replace(/^.*?: /, "") ?? "Not permitted.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That code is already in use for this scope.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

// Shared field helpers --------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on", z.boolean());

const requiredNumber = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().min(min).max(max));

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

const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(min).max(max).nullable(),
  );

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

/** "" means the group-wide catalogue (company_id null). */
const scopeCompanyId = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const codeField = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(30, "Use 30 characters or fewer")
  .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, hyphens, and underscores")
  .toUpperCase();

const nameField = z.string().trim().min(3, "Enter a name").max(120);

const currencyField = z
  .string()
  .trim()
  .length(3, "Use a three-letter currency code")
  .regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code")
  .toUpperCase();

/** Group-scoped rows need the plain permission; company rows the scoped one. */
async function requireConfigure(companyId: string | null) {
  return companyId
    ? requirePermissionInCompany(PERMISSIONS.PAYROLL_CONFIGURE, companyId)
    : requirePermission(PERMISSIONS.PAYROLL_CONFIGURE);
}

// ---------------------------------------------------------------------------
// Payroll groups
// ---------------------------------------------------------------------------

const payrollGroupSchema = z.object({
  company_id: uuidSchema,
  code: codeField,
  name: nameField,
  frequency: z.enum(["monthly", "weekly", "biweekly", "fortnightly"]),
  currency_code: currencyField,
  hourly_divisor: requiredNumber(1, 999999),
  period_days: requiredNumber(1, 31),
  rounding_mode: z.enum(["half_up", "half_even", "down", "up"]),
  rounding_dp: requiredInt(0, 4),
  payslip_footer: optionalText(300),
});

export async function createPayrollGroupAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(payrollGroupSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.PAYROLL_CONFIGURE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("payroll_groups")
      .insert({
        company_id: input.company_id,
        code: input.code,
        name: input.name,
        frequency: input.frequency,
        currency_code: input.currency_code,
        hourly_divisor: input.hourly_divisor,
        period_days: input.period_days,
        rounding_mode: input.rounding_mode,
        rounding_dp: input.rounding_dp,
        payslip_footer: input.payslip_footer,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "payroll.group_created",
      entityType: "payroll_groups",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        frequency: input.frequency,
        currency_code: input.currency_code,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Payroll periods
// ---------------------------------------------------------------------------

const payrollPeriodSchema = z.object({
  company_id: uuidSchema,
  payroll_group_id: uuidSchema,
  code: codeField,
  name: nameField,
  period_start: z.iso.date({ message: "Enter a valid start date" }),
  period_end: z.iso.date({ message: "Enter a valid end date" }),
  payment_date: z.iso.date({ message: "Enter a valid payment date" }),
  tax_year: requiredInt(2000, 2100),
  status: z.enum(["open", "processing", "closed"]),
});

export async function createPayrollPeriodAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(payrollPeriodSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.PAYROLL_CONFIGURE,
      input.company_id,
    );
    if (input.period_end < input.period_start) {
      return fail("VALIDATION_ERROR", "The period end must fall on or after the start.", {
        period_end: ["The period end must fall on or after the start."],
      });
    }
    if (input.payment_date < input.period_start) {
      return fail("VALIDATION_ERROR", "The payment date cannot precede the period start.", {
        payment_date: ["The payment date cannot precede the period start."],
      });
    }
    const supabase = await getServerSupabase();

    // The group must belong to the company the caller was authorised for.
    const { data: group } = await supabase
      .from("payroll_groups")
      .select("id, company_id, name")
      .eq("id", input.payroll_group_id)
      .single();
    if (!group) return fail("NOT_FOUND", "Payroll group not found.");
    if (group.company_id !== input.company_id) {
      return fail("VALIDATION_ERROR", "That payroll group belongs to another company.");
    }

    const { data: created, error } = await supabase
      .from("payroll_periods")
      .insert({
        company_id: input.company_id,
        payroll_group_id: input.payroll_group_id,
        code: input.code,
        name: input.name,
        period_start: input.period_start,
        period_end: input.period_end,
        payment_date: input.payment_date,
        tax_year: input.tax_year,
        status: input.status,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "payroll.period_created",
      entityType: "payroll_periods",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        group: group.name,
        period_start: input.period_start,
        period_end: input.period_end,
        payment_date: input.payment_date,
        tax_year: input.tax_year,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Earning types
// ---------------------------------------------------------------------------

const earningTypeSchema = z.object({
  company_id: scopeCompanyId,
  code: codeField,
  name: nameField,
  category: z.enum([
    "basic",
    "overtime",
    "allowance",
    "bonus",
    "commission",
    "back_pay",
    "leave_encashment",
    "benefit_in_kind",
    "reimbursement",
    "other",
  ]),
  is_taxable: checkbox,
  taxable_portion: requiredNumber(0, 1),
  affects_social_security: checkbox,
  affects_pension: checkbox,
  is_recurring_default: checkbox,
  prorate_on_partial_period: checkbox,
  gl_account: optionalText(40),
  sort_order: requiredInt(0, 9999),
});

export async function createEarningTypeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(earningTypeSchema, formDataToObject(formData));
    const ctx = await requireConfigure(input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("earning_types")
      .insert({
        company_id: input.company_id,
        code: input.code,
        name: input.name,
        category: input.category,
        is_taxable: input.is_taxable,
        taxable_portion: input.taxable_portion,
        affects_social_security: input.affects_social_security,
        affects_pension: input.affects_pension,
        is_recurring_default: input.is_recurring_default,
        prorate_on_partial_period: input.prorate_on_partial_period,
        gl_account: input.gl_account,
        sort_order: input.sort_order,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "payroll.earning_type_created",
      entityType: "earning_types",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        category: input.category,
        is_taxable: input.is_taxable,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Deduction types
// ---------------------------------------------------------------------------

const deductionTypeSchema = z.object({
  company_id: scopeCompanyId,
  code: codeField,
  name: nameField,
  category: z.enum([
    "statutory",
    "pension",
    "medical_aid",
    "loan",
    "advance",
    "union",
    "garnishment",
    "insurance",
    "unpaid_leave",
    "absence",
    "asset_recovery",
    "staff_purchase",
    "voluntary",
    "other",
  ]),
  reduces_taxable: checkbox,
  employer_matched: checkbox,
  priority: requiredInt(0, 9999),
  gl_account: optionalText(40),
});

export async function createDeductionTypeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(deductionTypeSchema, formDataToObject(formData));
    const ctx = await requireConfigure(input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("deduction_types")
      .insert({
        company_id: input.company_id,
        code: input.code,
        name: input.name,
        category: input.category,
        reduces_taxable: input.reduces_taxable,
        employer_matched: input.employer_matched,
        priority: input.priority,
        gl_account: input.gl_account,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "payroll.deduction_type_created",
      entityType: "deduction_types",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        category: input.category,
        reduces_taxable: input.reduces_taxable,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Exchange rates
// ---------------------------------------------------------------------------

const exchangeRateSchema = z.object({
  company_id: scopeCompanyId,
  from_currency: currencyField,
  to_currency: currencyField,
  rate: requiredNumber(0.00000001, 1_000_000_000),
  effective_from: z.iso.date({ message: "Enter a valid effective date" }),
  source: optionalText(200),
});

export async function createExchangeRateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(exchangeRateSchema, formDataToObject(formData));
    const ctx = await requireConfigure(input.company_id);
    if (input.from_currency === input.to_currency) {
      return fail("VALIDATION_ERROR", "The two currencies must differ.", {
        to_currency: ["The two currencies must differ."],
      });
    }
    const supabase = await getServerSupabase();

    // Close the open rate for this pair so only one is current at a time.
    let openQuery = supabase
      .from("exchange_rates")
      .select("id, effective_from")
      .eq("from_currency", input.from_currency)
      .eq("to_currency", input.to_currency)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    openQuery = input.company_id
      ? openQuery.eq("company_id", input.company_id)
      : openQuery.is("company_id", null);
    const { data: openRows } = await openQuery;
    const previous = openRows?.[0];

    if (previous && previous.effective_from >= input.effective_from) {
      return fail(
        "CONFLICT",
        `A rate for this pair already runs from ${previous.effective_from}; use a later effective date.`,
      );
    }

    const { data: created, error } = await supabase
      .from("exchange_rates")
      .insert({
        company_id: input.company_id,
        from_currency: input.from_currency,
        to_currency: input.to_currency,
        rate: input.rate,
        effective_from: input.effective_from,
        source: input.source,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    if (previous) {
      const dayBefore = new Date(input.effective_from);
      dayBefore.setDate(dayBefore.getDate() - 1);
      await supabase
        .from("exchange_rates")
        .update({ effective_to: dayBefore.toISOString().slice(0, 10) })
        .eq("id", previous.id);
    }

    await writeAudit({
      action: "payroll.exchange_rate_created",
      entityType: "exchange_rates",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        pair: `${input.from_currency}/${input.to_currency}`,
        rate: input.rate,
        effective_from: input.effective_from,
        source: input.source,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Tax bands
// ---------------------------------------------------------------------------

export interface TaxBandInput {
  band_order: number;
  lower_bound: number;
  upper_bound: number | null;
  rate_percent: number;
  cumulative_at_lower: number | null;
}

const bandSchema = z.object({
  band_order: z.number().int().min(1).max(50),
  lower_bound: z.number().min(0).max(1_000_000_000),
  upper_bound: z.number().min(0).max(1_000_000_000).nullable(),
  rate_percent: z.number().min(0).max(100),
  cumulative_at_lower: z.number().min(0).max(1_000_000_000).nullable(),
});

const bandsSchema = z
  .array(bandSchema)
  .min(1, "A progressive rule needs at least one band")
  .max(50);

/**
 * Replace the band table of one statutory rule version.
 *
 * Bands may only be edited while the version has never priced a locked or
 * paid payroll run — once results are locked the figures behind them must
 * stay reproducible, so a rate change belongs in a new effective-dated
 * version instead.
 */
export async function saveTaxBandsAction(
  ruleSetId: string,
  bands: TaxBandInput[],
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, ruleSetId);
    const parsed = parseOrThrow(bandsSchema, bands);
    const supabase = await getServerSupabase();

    const { data: rule } = await supabase
      .from("statutory_rule_sets")
      .select("id, company_id, code, name, calculation, effective_from")
      .eq("id", ruleSetId)
      .single();
    if (!rule) return fail("NOT_FOUND", "Statutory rule version not found.");
    if (rule.calculation !== "progressive_bands") {
      return fail(
        "VALIDATION_ERROR",
        "Only progressive-band rules carry a band table.",
      );
    }
    await requireConfigure(rule.company_id);

    // Ordered, non-overlapping, and only the last band may be open-ended.
    const ordered = [...parsed].sort((a, b) => a.band_order - b.band_order);
    const orders = new Set(ordered.map((b) => b.band_order));
    if (orders.size !== ordered.length) {
      return fail("VALIDATION_ERROR", "Each band needs a distinct order number.");
    }
    for (let i = 0; i < ordered.length; i += 1) {
      const band = ordered[i];
      if (band.upper_bound !== null && band.upper_bound <= band.lower_bound) {
        return fail(
          "VALIDATION_ERROR",
          `Band ${band.band_order}: the upper bound must exceed the lower bound.`,
        );
      }
      if (band.upper_bound === null && i !== ordered.length - 1) {
        return fail(
          "VALIDATION_ERROR",
          "Only the final band may be open-ended; give the earlier bands an upper bound.",
        );
      }
      const next = ordered[i + 1];
      if (next && band.upper_bound !== null && next.lower_bound < band.upper_bound) {
        return fail(
          "VALIDATION_ERROR",
          `Band ${next.band_order} starts below the top of band ${band.band_order}.`,
        );
      }
    }

    // Refuse when a locked or paid run already used this version.
    const { data: usage } = await supabase
      .from("payroll_deductions")
      .select("run_id")
      .eq("rule_set_id", ruleSetId)
      .limit(500);
    const runIds = [...new Set((usage ?? []).map((row) => row.run_id))];
    if (runIds.length > 0) {
      const { data: lockedRuns } = await supabase
        .from("payroll_runs")
        .select("reference")
        .in("id", runIds)
        .in("status", ["locked", "paid"])
        .limit(1);
      if (lockedRuns && lockedRuns.length > 0) {
        return fail(
          "CONFLICT",
          `Run ${lockedRuns[0].reference} is locked and was priced with this version. Create a new effective-dated version instead of editing these bands.`,
        );
      }
    }

    const { error: deleteError } = await supabase
      .from("tax_bands")
      .delete()
      .eq("rule_set_id", ruleSetId);
    if (deleteError) return sqlFail(deleteError);

    const { error: insertError } = await supabase.from("tax_bands").insert(
      ordered.map((band) => ({
        rule_set_id: ruleSetId,
        band_order: band.band_order,
        lower_bound: band.lower_bound,
        upper_bound: band.upper_bound,
        rate_percent: band.rate_percent,
        cumulative_at_lower: band.cumulative_at_lower,
      })),
    );
    if (insertError) return sqlFail(insertError);

    await writeAudit({
      action: "payroll.tax_bands_replaced",
      entityType: "tax_bands",
      entityId: ruleSetId,
      companyId: rule.company_id,
      newValues: {
        rule: rule.code,
        effective_from: rule.effective_from,
        bands: ordered.length,
        top_rate: ordered[ordered.length - 1]?.rate_percent ?? null,
      },
    });
    revalidatePath(CONFIG_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Loan types
// ---------------------------------------------------------------------------

const loanTypeSchema = z.object({
  company_id: uuidSchema,
  code: codeField,
  name: nameField,
  interest_method: z.enum(["none", "flat", "reducing_balance"]),
  interest_rate_percent: requiredNumber(0, 100),
  max_amount: optionalNumber(0, 100_000_000),
  max_term_months: optionalInt(1, 240),
  max_percent_of_net: requiredNumber(0, 100),
  requires_guarantor: checkbox,
  deduction_type_id: optionalUuid,
});

export async function createLoanTypeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(loanTypeSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.LOANS_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("loan_types")
      .insert({
        company_id: input.company_id,
        code: input.code,
        name: input.name,
        interest_method: input.interest_method,
        interest_rate_percent: input.interest_rate_percent,
        max_amount: input.max_amount,
        max_term_months: input.max_term_months,
        max_percent_of_net: input.max_percent_of_net,
        requires_guarantor: input.requires_guarantor,
        deduction_type_id: input.deduction_type_id,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "payroll.loan_type_created",
      entityType: "loan_types",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        interest_method: input.interest_method,
        interest_rate_percent: input.interest_rate_percent,
        max_amount: input.max_amount,
        max_term_months: input.max_term_months,
      },
    });
    revalidatePath(LOANS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Salary advances
// ---------------------------------------------------------------------------

/**
 * Approve or reject a salary advance. Mirrors decide_employee_loan: the
 * decider must hold loans.manage in the company and may never decide a
 * request raised against their own employee record.
 */
export async function decideSalaryAdvanceAction(
  advanceId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, advanceId);
    const trimmedNote = note?.trim() ?? "";
    if (action === "reject" && trimmedNote.length < 3) {
      return fail("VALIDATION_ERROR", "Give a reason for rejecting the advance.");
    }
    const supabase = await getServerSupabase();

    const { data: advance } = await supabase
      .from("salary_advance_requests")
      .select("id, company_id, employee_id, amount, currency_code, status")
      .eq("id", advanceId)
      .single();
    if (!advance) return fail("NOT_FOUND", "Salary advance request not found.");
    if (advance.status !== "pending") {
      return fail("CONFLICT", `This advance is already ${advance.status}.`);
    }
    await requirePermissionInCompany(PERMISSIONS.LOANS_MANAGE, advance.company_id);

    const { data: employee } = await supabase
      .from("employees")
      .select("id, profile_id")
      .eq("id", advance.employee_id)
      .single();
    if (employee?.profile_id && employee.profile_id === ctx.userId) {
      return fail("FORBIDDEN", "You cannot decide your own salary advance.");
    }

    const { error } = await supabase
      .from("salary_advance_requests")
      .update({
        status: action === "approve" ? "approved" : "rejected",
        decided_by: ctx.userId,
        decided_at: new Date().toISOString(),
        decision_note: trimmedNote || null,
      })
      .eq("id", advanceId)
      .eq("status", "pending");
    if (error) return sqlFail(error);

    await writeAudit({
      action: action === "approve" ? "advance.approved" : "advance.rejected",
      entityType: "salary_advance_requests",
      entityId: advanceId,
      companyId: advance.company_id,
      newValues: { amount: advance.amount, currency_code: advance.currency_code },
      reason: trimmedNote || null,
    });
    revalidatePath(LOANS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
