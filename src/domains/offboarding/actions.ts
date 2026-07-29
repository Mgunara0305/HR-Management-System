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
 * Offboarding server actions.
 *
 * The controls are in SQL, not here (`20260728000067_offboarding.sql`): final
 * pay cannot be approved while a mandatory clearance item is open, an approved
 * settlement's figures are frozen, waiving an item needs a reason, and closing
 * a case archives the employee record rather than deleting it. None of that is
 * re-implemented in TypeScript. These actions record facts, and when the
 * database refuses, its words are what the user reads.
 *
 * The settlement totals — `gross_payable`, `total_deductions`, `net_payable` —
 * are computed by a trigger. Nothing here adds them up; the components are
 * written and the row is read back.
 *
 * Exit interview narrative never enters the audit log. Audit entries carry
 * identifiers and structural facts only; the interview record itself is the
 * place candid feedback lives, and it is restricted by row level security.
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

/** A yes / no / not-recorded select, which the column stores as a nullable boolean. */
const triState = z.preprocess(
  (v) => (v === "yes" ? true : v === "no" ? false : null),
  z.boolean().nullable(),
);

function optionalText(max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );
}

/**
 * A settlement component. Blank means zero — a worksheet left empty is a
 * statement that nothing is owed under that heading, not a missing value.
 * `z.coerce.number()` misbehaves inside pipes on zod v4, so the coercion is an
 * explicit preprocess.
 */
const money = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? 0 : Number(v)),
  z
    .number({ message: "Enter an amount" })
    .min(0, "Enter zero or a positive amount")
    .max(1_000_000_000, "That amount is implausibly large"),
);

interface CaseScope {
  id: string;
  company_id: string;
  employee_id: string;
}

/** Read the case behind an id, or say it is not there. RLS decides visibility. */
async function loadCase(caseId: string): Promise<CaseScope | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("offboarding_cases")
    .select("id, company_id, employee_id")
    .eq("id", caseId)
    .maybeSingle();
  return data ?? null;
}

// ---------------------------------------------------------------------------
// The case
// ---------------------------------------------------------------------------

const initiateSchema = z
  .object({
    company_id: uuidSchema,
    employee_id: uuidSchema,
    reference: optionalText(40),
    reason: z.enum([
      "resignation",
      "dismissal",
      "redundancy",
      "retirement",
      "end_of_contract",
      "death",
      "abscondment",
      "mutual",
      "other",
    ]),
    reason_detail: optionalText(1000),
    notice_given_on: optionalDate,
    last_working_day: z.iso.date({ message: "Enter the last working day" }),
    termination_date: z.iso.date({ message: "Enter the termination date" }),
    notice_period_days: z.preprocess(
      (v) => (v === "" || v === undefined ? null : Number(v)),
      z.number().int().min(0).max(3650).nullable(),
    ),
    notice_worked: z.preprocess(
      (v) => (v === "yes" ? true : v === "no" ? false : null),
      z.boolean().nullable(),
    ),
    payment_in_lieu: checkbox,
    handover_to_employee_id: optionalUuid,
    handover_notes: optionalText(4000),
  })
  .refine((input) => input.employee_id !== input.handover_to_employee_id, {
    message: "Somebody cannot hand over to themselves",
    path: ["handover_to_employee_id"],
  });

/**
 * Open an offboarding case. The clearance list is not built here — it is
 * generated from the asset, loan, advance and leave records afterwards, so it
 * reflects what those modules actually say is outstanding.
 */
export async function initiateOffboardingAction(
  _prev: ActionResult<{ caseId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ caseId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(initiateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const caseId = crypto.randomUUID();
    const { error } = await supabase.from("offboarding_cases").insert({
      id: caseId,
      company_id: input.company_id,
      employee_id: input.employee_id,
      reference: input.reference,
      reason: input.reason,
      reason_detail: input.reason_detail,
      notice_given_on: input.notice_given_on,
      last_working_day: input.last_working_day,
      termination_date: input.termination_date,
      notice_period_days: input.notice_period_days,
      notice_worked: input.notice_worked,
      payment_in_lieu: input.payment_in_lieu,
      handover_to_employee_id: input.handover_to_employee_id,
      handover_notes: input.handover_notes,
      initiated_by: ctx.userId,
    });
    if (error) {
      // A partial unique index allows only one live case per employee.
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "This employee already has an offboarding case that is not completed or cancelled, or that reference is taken.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "offboarding.case_initiated",
      entityType: "offboarding_cases",
      entityId: caseId,
      companyId: input.company_id,
      newValues: {
        employee_id: input.employee_id,
        reason: input.reason,
        last_working_day: input.last_working_day,
        termination_date: input.termination_date,
      },
    });
    revalidatePath("/offboarding");
    return ok({ caseId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Clearance
// ---------------------------------------------------------------------------

/**
 * Build the clearance list from the live records — assets still issued, loans
 * with a balance, unacquitted advances, the leave balance per type — plus the
 * standard items. Safe to run again as things change: a unique index on
 * (case, area, item) means nothing is duplicated.
 *
 * The function writes its own audit entry, so this action does not add a second.
 */
export async function generateClearanceAction(
  caseId: string,
): Promise<ActionResult<{ items: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, caseId);
    const record = await loadCase(caseId);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      record.company_id,
    );

    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("generate_clearance_list", {
      p_case: caseId,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/offboarding/${caseId}`);
    revalidatePath("/offboarding");
    return ok({ items: (data as number | null) ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}

const CLEARABLE_STATUSES = [
  "outstanding",
  "in_progress",
  "cleared",
  "waived",
  "not_applicable",
] as const;

/**
 * Clear, waive or reopen a clearance item.
 *
 * A waiver needs a reason — the trigger refuses one shorter than five
 * characters — because waiving a mandatory item is what releases final pay.
 */
export async function setClearanceItemAction(
  itemId: string,
  status: (typeof CLEARABLE_STATUSES)[number],
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, itemId);
    parseOrThrow(z.enum(CLEARABLE_STATUSES), status);
    const trimmed = note?.trim() ?? "";

    if (status === "waived" && trimmed.length < 5) {
      return fail(
        "VALIDATION_ERROR",
        "Waiving a clearance item requires a reason of at least 5 characters.",
      );
    }

    const supabase = await getServerSupabase();
    const { data: item } = await supabase
      .from("clearance_items")
      .select("id, offboarding_id, area, item, is_mandatory, status")
      .eq("id", itemId)
      .maybeSingle();
    if (!item) return fail("NOT_FOUND", "Clearance item not found.");

    const record = await loadCase(item.offboarding_id);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    // The row-level policy also admits the item's own owner, so this is not the
    // only way in — but anyone reaching it through the case page holds this.
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      record.company_id,
    );

    // `guard_clearance_item` stamps who cleared it and when. Reopening takes
    // that stamp back off, so a reopened item never looks settled.
    const reopened = status === "outstanding" || status === "in_progress";
    const { error } = await supabase
      .from("clearance_items")
      .update({
        status,
        clearance_note: trimmed || null,
        waiver_reason: status === "waived" ? trimmed : null,
        ...(reopened ? { cleared_at: null, cleared_by: null } : {}),
      })
      .eq("id", itemId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "offboarding.clearance_item_updated",
      entityType: "clearance_items",
      entityId: itemId,
      companyId: record.company_id,
      previousValues: { status: item.status },
      newValues: {
        status,
        area: item.area,
        is_mandatory: item.is_mandatory,
      },
      reason: trimmed || null,
    });
    revalidatePath(`/offboarding/${item.offboarding_id}`);
    revalidatePath("/offboarding");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const manualItemSchema = z.object({
  offboarding_id: uuidSchema,
  area: z.enum([
    "assets",
    "it_access",
    "finance",
    "payroll",
    "hr",
    "line_manager",
    "facilities",
    "security",
    "library",
    "other",
  ]),
  item: z.string().trim().min(3, "Say what has to be cleared").max(200),
  detail: optionalText(1000),
  is_mandatory: checkbox,
  owner_employee_id: optionalUuid,
  amount_outstanding: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(0).max(1_000_000_000).nullable(),
  ),
  currency_code: z.preprocess(
    (v) => (v === "" || v === undefined ? null : String(v).trim().toUpperCase()),
    z.string().length(3, "Use a three-letter currency code").nullable(),
  ),
});

/** Add an item the generated list could not know about. */
export async function addClearanceItemAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(manualItemSchema, formDataToObject(formData));
    const record = await loadCase(input.offboarding_id);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      record.company_id,
    );

    if (input.amount_outstanding !== null && input.currency_code === null) {
      return fail(
        "VALIDATION_ERROR",
        "An amount needs a currency.",
        { currency_code: ["Give the currency for that amount"] },
      );
    }

    const supabase = await getServerSupabase();
    const { error } = await supabase.from("clearance_items").insert({
      offboarding_id: input.offboarding_id,
      area: input.area,
      item: input.item,
      detail: input.detail,
      source: "manual",
      is_mandatory: input.is_mandatory,
      owner_employee_id: input.owner_employee_id,
      amount_outstanding: input.amount_outstanding,
      currency_code: input.currency_code,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "That item already exists on this case in that area.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "offboarding.clearance_item_added",
      entityType: "clearance_items",
      companyId: record.company_id,
      entityId: input.offboarding_id,
      newValues: {
        area: input.area,
        item: input.item,
        is_mandatory: input.is_mandatory,
      },
    });
    revalidatePath(`/offboarding/${input.offboarding_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Final settlement
// ---------------------------------------------------------------------------

const settlementSchema = z.object({
  offboarding_id: uuidSchema,
  currency_code: z.string().trim().length(3).toUpperCase(),
  outstanding_salary: money,
  leave_days_paid: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? 0 : Number(v)),
    z.number().min(0, "Enter zero or more days").max(3650),
  ),
  leave_payment: money,
  notice_payment: money,
  severance_payment: money,
  other_payments: money,
  other_payments_note: optionalText(500),
  loan_recovery: money,
  advance_recovery: money,
  asset_recovery: money,
  other_deductions: money,
  other_deductions_note: optionalText(500),
  calculation_note: optionalText(2000),
});

export interface SettlementTotals {
  settlementId: string;
  gross_payable: number;
  total_deductions: number;
  net_payable: number;
  currency_code: string;
}

/**
 * Write the settlement components and read the derived totals back.
 *
 * `gross_payable`, `total_deductions` and `net_payable` are produced by
 * `app.compute_final_settlement()` on insert and update. They are deliberately
 * not sent, and not calculated here: the figure the employee is paid comes from
 * one place, and that place is the database.
 */
export async function calculateSettlementAction(
  _prev: ActionResult<SettlementTotals> | undefined,
  formData: FormData,
): Promise<ActionResult<SettlementTotals>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(settlementSchema, formDataToObject(formData));
    const record = await loadCase(input.offboarding_id);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      record.company_id,
    );

    if (input.other_payments > 0 && !input.other_payments_note) {
      return fail("VALIDATION_ERROR", "Say what the other payment is for.", {
        other_payments_note: ["Describe the other payment"],
      });
    }
    if (input.other_deductions > 0 && !input.other_deductions_note) {
      return fail("VALIDATION_ERROR", "Say what the other deduction is for.", {
        other_deductions_note: ["Describe the other deduction"],
      });
    }

    const supabase = await getServerSupabase();
    const { data: existing } = await supabase
      .from("final_settlements")
      .select("id, status")
      .eq("offboarding_id", input.offboarding_id)
      .maybeSingle();

    if (existing && (existing.status === "approved" || existing.status === "paid")) {
      return fail(
        "CONFLICT",
        "This settlement has been approved — its figures cannot be changed.",
      );
    }

    const components = {
      outstanding_salary: input.outstanding_salary,
      leave_days_paid: input.leave_days_paid,
      leave_payment: input.leave_payment,
      notice_payment: input.notice_payment,
      severance_payment: input.severance_payment,
      other_payments: input.other_payments,
      other_payments_note: input.other_payments_note,
      loan_recovery: input.loan_recovery,
      advance_recovery: input.advance_recovery,
      asset_recovery: input.asset_recovery,
      other_deductions: input.other_deductions,
      other_deductions_note: input.other_deductions_note,
      calculation_note: input.calculation_note,
      currency_code: input.currency_code,
      status: "calculated",
      calculated_at: new Date().toISOString(),
    };

    const settlementId = existing?.id ?? crypto.randomUUID();
    const { error } = existing
      ? await supabase
          .from("final_settlements")
          .update(components)
          .eq("id", existing.id)
      : await supabase.from("final_settlements").insert({
          id: settlementId,
          company_id: record.company_id,
          offboarding_id: input.offboarding_id,
          employee_id: record.employee_id,
          created_by: ctx.userId,
          ...components,
        });
    if (error) return sqlFail(error);

    // Read the totals the trigger produced rather than assuming them.
    const { data: saved } = await supabase
      .from("final_settlements")
      .select("id, gross_payable, total_deductions, net_payable, currency_code")
      .eq("id", settlementId)
      .single();
    if (!saved) return fail("NOT_FOUND", "The settlement could not be read back.");

    await writeAudit({
      action: "offboarding.settlement_calculated",
      entityType: "final_settlements",
      entityId: saved.id,
      companyId: record.company_id,
      newValues: {
        status: "calculated",
        gross_payable: saved.gross_payable,
        total_deductions: saved.total_deductions,
        net_payable: saved.net_payable,
        currency_code: saved.currency_code,
      },
    });
    revalidatePath(`/offboarding/${input.offboarding_id}`);
    revalidatePath(`/offboarding/${input.offboarding_id}/settlement`);
    revalidatePath("/offboarding");
    return ok({
      settlementId: saved.id,
      gross_payable: Number(saved.gross_payable),
      total_deductions: Number(saved.total_deductions),
      net_payable: Number(saved.net_payable),
      currency_code: saved.currency_code,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve the final payment.
 *
 * The database refuses while any mandatory clearance item is still open, and
 * says how many. That refusal is passed through word for word — it is the whole
 * point of the control, and paraphrasing it would hide the count.
 *
 * The function writes its own audit entry, so this action does not add a second.
 */
export async function approveSettlementAction(
  settlementId: string,
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, settlementId);
    const supabase = await getServerSupabase();

    const { data: settlement } = await supabase
      .from("final_settlements")
      .select("id, company_id, offboarding_id")
      .eq("id", settlementId)
      .maybeSingle();
    if (!settlement) return fail("NOT_FOUND", "Settlement not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_APPROVE,
      settlement.company_id,
    );

    const { data, error } = await supabase.rpc("approve_final_settlement", {
      p_settlement: settlementId,
      p_note: note?.trim() || undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/offboarding/${settlement.offboarding_id}`);
    revalidatePath(`/offboarding/${settlement.offboarding_id}/settlement`);
    revalidatePath("/offboarding");
    return ok({ status: (data as string | null) ?? "approved" });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Exit interview
// ---------------------------------------------------------------------------

const exitInterviewSchema = z.object({
  offboarding_id: uuidSchema,
  conducted_on: optionalDate,
  conducted_by_employee_id: optionalUuid,
  declined: checkbox,
  primary_reason: optionalText(60),
  would_recommend: triState,
  would_return: triState,
  what_worked: optionalText(4000),
  what_did_not: optionalText(4000),
  management_feedback: optionalText(4000),
  suggestions: optionalText(4000),
  names_individuals: checkbox,
  share_with_manager: checkbox,
});

/**
 * Record an exit interview.
 *
 * Row level security admits the leaver, offboarding managers, and the line
 * manager only when `share_with_manager` is set. Nothing here widens that, and
 * the two flags are written exactly as the form states them — the sharing
 * choice belongs to whoever conducts the interview, made deliberately, not
 * inferred from anything else on the record.
 */
export async function recordExitInterviewAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(exitInterviewSchema, formDataToObject(formData));
    const record = await loadCase(input.offboarding_id);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_MANAGE,
      record.company_id,
    );

    const supabase = await getServerSupabase();
    const { data: existing } = await supabase
      .from("exit_interviews")
      .select("id")
      .eq("offboarding_id", input.offboarding_id)
      .maybeSingle();

    const values = {
      conducted_on: input.conducted_on,
      conducted_by_employee_id: input.conducted_by_employee_id,
      declined: input.declined,
      primary_reason: input.primary_reason,
      would_recommend: input.would_recommend,
      would_return: input.would_return,
      what_worked: input.what_worked,
      what_did_not: input.what_did_not,
      management_feedback: input.management_feedback,
      suggestions: input.suggestions,
      names_individuals: input.names_individuals,
      share_with_manager: input.share_with_manager,
    };

    const { error } = existing
      ? await supabase.from("exit_interviews").update(values).eq("id", existing.id)
      : await supabase.from("exit_interviews").insert({
          company_id: record.company_id,
          offboarding_id: input.offboarding_id,
          employee_id: record.employee_id,
          created_by: ctx.userId,
          ...values,
        });
    if (error) return sqlFail(error);

    // Structural facts only. What the leaver actually said stays in the record.
    await writeAudit({
      action: existing
        ? "offboarding.exit_interview_updated"
        : "offboarding.exit_interview_recorded",
      entityType: "exit_interviews",
      entityId: input.offboarding_id,
      companyId: record.company_id,
      newValues: {
        declined: input.declined,
        conducted_on: input.conducted_on,
        names_individuals: input.names_individuals,
        share_with_manager: input.share_with_manager,
      },
    });
    revalidatePath(`/offboarding/${input.offboarding_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Closing the case
// ---------------------------------------------------------------------------

/**
 * Close the offboarding.
 *
 * The database refuses while a mandatory clearance item is open or the
 * settlement is unapproved, then sets the employment status from the reason and
 * archives the employee record — it is never deleted, because the history has to
 * survive the person leaving.
 *
 * The function writes its own audit entry, so this action does not add a second.
 */
export async function completeOffboardingAction(
  caseId: string,
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, caseId);
    const record = await loadCase(caseId);
    if (!record) return fail("NOT_FOUND", "Offboarding case not found.");
    await requirePermissionInCompany(
      PERMISSIONS.OFFBOARDING_APPROVE,
      record.company_id,
    );

    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("complete_offboarding", {
      p_case: caseId,
      p_note: note?.trim() || undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/offboarding/${caseId}`);
    revalidatePath("/offboarding");
    revalidatePath("/employees");
    return ok({ status: (data as string | null) ?? "completed" });
  } catch (err) {
    return toActionResult(err);
  }
}
