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

// ---------------------------------------------------------------------------
// Run lifecycle
// ---------------------------------------------------------------------------

const createRunSchema = z.object({
  company_id: uuidSchema,
  payroll_group_id: uuidSchema,
  period_id: uuidSchema,
  run_type: z.enum(["regular", "off_cycle", "bonus", "final", "correction", "retroactive"]),
  reference: z.string().trim().min(3).max(60),
});

export async function createPayrollRunAction(
  _prev: ActionResult<{ runId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ runId: string }>> {
  try {
    const input = parseOrThrow(createRunSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.PAYROLL_PROCESS, input.company_id);
    const supabase = await getServerSupabase();

    const runId = crypto.randomUUID();
    const { error } = await supabase.from("payroll_runs").insert({
      id: runId,
      company_id: input.company_id,
      payroll_group_id: input.payroll_group_id,
      period_id: input.period_id,
      run_type: input.run_type,
      reference: input.reference,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A live run already exists for that period, or the reference is taken.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "payroll.run_created",
      entityType: "payroll_runs",
      entityId: runId,
      companyId: input.company_id,
      newValues: { reference: input.reference, run_type: input.run_type },
    });
    revalidatePath("/payroll");
    return ok({ runId });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function calculatePayrollRunAction(
  runId: string,
): Promise<ActionResult<{ employees: number; blockers: number; warnings: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("calculate_payroll_run", {
      p_run: runId,
    });
    if (error) return sqlFail(error);
    const result = data as { employees?: number; blockers?: number; warnings?: number } | null;
    revalidatePath(`/payroll/${runId}`);
    revalidatePath("/payroll");
    return ok({
      employees: result?.employees ?? 0,
      blockers: result?.blockers ?? 0,
      warnings: result?.warnings ?? 0,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function transitionPayrollRunAction(
  runId: string,
  action: "submit" | "approve" | "lock" | "pay" | "reopen",
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    if (action === "reopen" && (!note || note.trim().length < 10)) {
      return fail(
        "VALIDATION_ERROR",
        "Reopening a locked payroll requires a reason of at least 10 characters.",
      );
    }
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("transition_payroll_run", {
      p_run: runId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath(`/payroll/${runId}`);
    revalidatePath("/payroll");
    return ok({ status: data ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function acknowledgeExceptionAction(
  exceptionId: string,
  note: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, exceptionId);
    if (!note || note.trim().length < 5) {
      return fail("VALIDATION_ERROR", "Explain why this exception is acceptable.");
    }
    const supabase = await getServerSupabase();
    const { data: exception } = await supabase
      .from("payroll_exceptions")
      .select("id, run_id, code, severity")
      .eq("id", exceptionId)
      .single();
    if (!exception) return fail("NOT_FOUND", "Exception not found.");

    const { error } = await supabase
      .from("payroll_exceptions")
      .update({
        status: "acknowledged",
        acknowledged_by: ctx.userId,
        acknowledged_at: new Date().toISOString(),
        note: note.trim(),
      })
      .eq("id", exceptionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "payroll.exception_acknowledged",
      entityType: "payroll_exceptions",
      entityId: exceptionId,
      newValues: { code: exception.code, severity: exception.severity },
      reason: note.trim(),
    });
    revalidatePath(`/payroll/${exception.run_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

export async function generatePayslipsAction(
  runId: string,
): Promise<ActionResult<{ count: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("generate_payslips", { p_run: runId });
    if (error) return sqlFail(error);
    revalidatePath(`/payroll/${runId}`);
    return ok({ count: (data as number | null) ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function publishPayslipsAction(
  runId: string,
): Promise<ActionResult<{ count: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("publish_payslips", { p_run: runId });
    if (error) return sqlFail(error);
    revalidatePath(`/payroll/${runId}`);
    revalidatePath("/my/payslips");
    return ok({ count: (data as number | null) ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function generateBankBatchAction(
  runId: string,
): Promise<ActionResult<{ batchId: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("generate_bank_batch", { p_run: runId });
    if (error) return sqlFail(error);
    revalidatePath(`/payroll/${runId}`);
    return ok({ batchId: data as string });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function generateJournalAction(
  runId: string,
): Promise<ActionResult<{ journalId: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, runId);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("generate_payroll_journal", {
      p_run: runId,
    });
    if (error) return sqlFail(error);
    revalidatePath(`/payroll/${runId}`);
    return ok({ journalId: data as string });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Bank file export. The full account numbers live only here and in the batch
 * items table; the export is permission-gated and audited with a row count.
 */
export async function exportBankFileAction(
  batchId: string,
): Promise<ActionResult<{ csv: string; fileName: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, batchId);
    const supabase = await getServerSupabase();

    const { data: batch } = await supabase
      .from("bank_payment_batches")
      .select("id, company_id, reference, payment_date, currency_code, total_amount")
      .eq("id", batchId)
      .single();
    if (!batch) return fail("NOT_FOUND", "Bank batch not found.");
    await requirePermissionInCompany(PERMISSIONS.PAYROLL_EXPORT, batch.company_id);

    const { data: items } = await supabase
      .from("bank_payment_items")
      .select("account_name, account_number, bank_name, branch_code, amount, reference")
      .eq("batch_id", batchId);

    const header = "account_name,account_number,bank_name,branch_code,amount,reference";
    const rows = (items ?? []).map((i) =>
      [
        `"${(i.account_name ?? "").replace(/"/g, '""')}"`,
        i.account_number,
        `"${(i.bank_name ?? "").replace(/"/g, '""')}"`,
        i.branch_code ?? "",
        Number(i.amount).toFixed(2),
        `"${(i.reference ?? "").replace(/"/g, '""')}"`,
      ].join(","),
    );

    await supabase.from("bank_payment_batches").update({ status: "exported" }).eq("id", batchId);
    await writeAudit({
      action: "payroll.bank_file_exported",
      entityType: "bank_payment_batches",
      entityId: batchId,
      companyId: batch.company_id,
      newValues: { rows: rows.length, total: batch.total_amount },
    });

    return ok({
      csv: [header, ...rows].join("\n"),
      fileName: `${batch.reference}-${batch.payment_date}.csv`,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Employee payroll master
// ---------------------------------------------------------------------------

const compensationSchema = z.object({
  employee_id: uuidSchema,
  basic_salary: z.preprocess((v) => Number(v), z.number().min(0).max(100_000_000)),
  effective_from: z.iso.date({ message: "Enter a valid effective date" }),
  currency_code: z.string().trim().length(3).toUpperCase(),
  reason: z.string().trim().min(3, "Give a reason for the change").max(300),
});

export async function setCompensationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(compensationSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("set_employee_compensation", {
      p_employee: input.employee_id,
      p_basic: input.basic_salary,
      p_effective_from: input.effective_from,
      p_currency: input.currency_code,
      p_reason: input.reason,
    });
    if (error) return sqlFail(error);
    revalidatePath(`/employees/${input.employee_id}/payroll`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const bankSchema = z.object({
  employee_id: uuidSchema,
  bank_name: z.string().trim().min(2).max(120),
  branch_code: z.string().trim().max(20).optional(),
  account_name: z.string().trim().min(2).max(150),
  account_number: z.string().trim().min(4).max(40),
  account_type: z.enum(["savings", "current", "transmission", "other"]),
  currency_code: z.string().trim().length(3).toUpperCase(),
});

export async function saveBankAccountAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(bankSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("company_id")
      .eq("id", input.employee_id)
      .single();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_MANAGE_BANK,
      employee.company_id,
    );

    // Supersede the previous primary account rather than editing it.
    await supabase
      .from("employee_bank_accounts")
      .update({ is_primary: false, is_archived: true })
      .eq("employee_id", input.employee_id)
      .eq("is_primary", true);

    const { error } = await supabase.from("employee_bank_accounts").insert({
      employee_id: input.employee_id,
      company_id: employee.company_id,
      bank_name: input.bank_name,
      branch_code: input.branch_code ?? null,
      account_name: input.account_name,
      account_number: input.account_number,
      account_type: input.account_type,
      currency_code: input.currency_code,
      is_primary: true,
    });
    if (error) return sqlFail(error);

    // Account numbers never enter the audit payload — field names only.
    await writeAudit({
      action: "employee.bank_details_changed",
      entityType: "employee_bank_accounts",
      companyId: employee.company_id,
      entityId: input.employee_id,
      newValues: { fields: ["bank_name", "account_name", "account_number"] },
    });
    revalidatePath(`/employees/${input.employee_id}/payroll`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------

const loanSchema = z.object({
  employee_id: uuidSchema,
  loan_type_id: uuidSchema,
  principal: z.preprocess((v) => Number(v), z.number().positive().max(10_000_000)),
  term_months: z.preprocess((v) => Number(v), z.number().int().min(1).max(120)),
  start_date: z.iso.date(),
  purpose: z.string().trim().max(300).optional(),
});

export async function requestLoanAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(loanSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const [{ data: employee }, { data: loanType }] = await Promise.all([
      supabase.from("employees").select("company_id").eq("id", input.employee_id).single(),
      supabase
        .from("loan_types")
        .select("*")
        .eq("id", input.loan_type_id)
        .single(),
    ]);
    if (!employee || !loanType) return fail("NOT_FOUND", "Employee or loan type not found.");

    if (loanType.max_amount && input.principal > Number(loanType.max_amount)) {
      return fail("VALIDATION_ERROR", `This loan type is capped at ${loanType.max_amount}.`);
    }
    if (loanType.max_term_months && input.term_months > loanType.max_term_months) {
      return fail(
        "VALIDATION_ERROR",
        `This loan type allows at most ${loanType.max_term_months} months.`,
      );
    }

    const rate = Number(loanType.interest_rate_percent ?? 0);
    const total =
      loanType.interest_method === "none"
        ? input.principal
        : Math.round(input.principal * (1 + rate / 100) * 100) / 100;
    const instalment = Math.round((total / input.term_months) * 100) / 100;

    const { error } = await supabase.from("employee_loans").insert({
      employee_id: input.employee_id,
      company_id: employee.company_id,
      loan_type_id: input.loan_type_id,
      reference: `LN-${new Date().getFullYear()}-${Math.floor(Math.random() * 90000 + 10000)}`,
      principal: input.principal,
      interest_rate_percent: rate,
      interest_method: loanType.interest_method,
      total_repayable: total,
      instalment_amount: instalment,
      term_months: input.term_months,
      start_date: input.start_date,
      purpose: input.purpose ?? null,
      balance: 0,
      requested_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    revalidatePath("/payroll/loans");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function decideLoanAction(
  loanId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, loanId);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("decide_employee_loan", {
      p_loan: loanId,
      p_action: action,
      p_note: note ?? undefined,
    });
    if (error) return sqlFail(error);
    revalidatePath("/payroll/loans");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Statutory configuration
// ---------------------------------------------------------------------------

const ruleSchema = z.object({
  company_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  code: z.string().trim().min(2).max(30).toUpperCase(),
  name: z.string().trim().min(3).max(120),
  kind: z.enum(["income_tax", "social_security", "levy", "pension", "other"]),
  // Which statutory rule this is, and what it is charged on. Both come from
  // the catalogues rather than a fixed list here, so adding a statutory rule
  // is a database row — but they are required, because "a levy" is not enough
  // to know whether it is charged on gross, on tax, or on the wage bill.
  rule_type: z.string().trim().min(2).max(40),
  calculation_base: z.string().trim().min(2).max(40),
  pay_frequency: z.enum(["daily", "weekly", "fortnightly", "monthly", "annual"]),
  calculation: z.enum(["progressive_bands", "percentage", "percentage_capped", "fixed_amount"]),
  basis: z.enum(["taxable_gross", "gross", "basic", "other_rule_result"]),
  source_document: z.string().trim().min(3, "Name the document this figure comes from").max(300),
  source_published_date: z.iso.date(),
  employee_rate: z.preprocess((v) => (v === "" ? 0 : Number(v)), z.number().min(0).max(100)),
  employer_rate: z.preprocess((v) => (v === "" ? 0 : Number(v)), z.number().min(0).max(100)),
  ceiling_amount: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().positive().nullable(),
  ),
  deduction_type_id: uuidSchema,
  effective_from: z.iso.date(),
  source_reference: z.string().trim().min(5, "Record where these figures came from").max(300),
});

/**
 * Create a new effective-dated statutory rule version. The previous open
 * version is closed the day before, so historical runs keep their rates.
 */
export async function createStatutoryRuleAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(ruleSchema, formDataToObject(formData));
    if (input.company_id) {
      await requirePermissionInCompany(PERMISSIONS.PAYROLL_CONFIGURE, input.company_id);
    } else {
      await requirePermission(PERMISSIONS.PAYROLL_CONFIGURE);
    }
    const supabase = await getServerSupabase();

    let currentQuery = supabase
      .from("statutory_rule_sets")
      .select("id, effective_from")
      .eq("code", input.code)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    currentQuery = input.company_id
      ? currentQuery.eq("company_id", input.company_id)
      : currentQuery.is("company_id", null);
    const { data: current } = await currentQuery;
    const previous = current?.[0];

    if (previous && previous.effective_from >= input.effective_from) {
      return fail(
        "CONFLICT",
        `A version already exists from ${previous.effective_from}; use a later effective date.`,
      );
    }

    const { error } = await supabase.from("statutory_rule_sets").insert({
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      kind: input.kind,
      calculation: input.calculation,
      basis: input.basis,
      employee_rate: input.employee_rate,
      employer_rate: input.employer_rate,
      ceiling_amount: input.ceiling_amount,
      deduction_type_id: input.deduction_type_id,
      effective_from: input.effective_from,
      source_reference: input.source_reference,
      rule_type: input.rule_type,
      calculation_base: input.calculation_base,
      pay_frequency: input.pay_frequency,
      source_document: input.source_document,
      source_published_date: input.source_published_date,
      // Created as a draft, entered by whoever is filling this in. Approval is
      // a separate act by a different person — stamping approved_by here would
      // be self-approval, which is the thing commissioning exists to prevent.
      entered_by: ctx.userId,
      status: "draft",
      is_placeholder: false,
    });
    if (error) return sqlFail(error);

    if (previous) {
      const dayBefore = new Date(input.effective_from);
      dayBefore.setDate(dayBefore.getDate() - 1);
      await supabase
        .from("statutory_rule_sets")
        .update({ effective_to: dayBefore.toISOString().slice(0, 10) })
        .eq("id", previous.id);
    }

    await writeAudit({
      action: "payroll.statutory_rule_created",
      entityType: "statutory_rule_sets",
      companyId: input.company_id,
      newValues: {
        code: input.code,
        effective_from: input.effective_from,
        source: input.source_reference,
      },
    });
    revalidatePath("/payroll/configuration");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
