"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  getAccessContext,
  requirePermissionInCompany,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import type { PermissionKey } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Travel and expense writes (EXP-001).
 *
 * Three rules shape this file.
 *
 * **The database prices per diem and mileage, not this module.** A per diem
 * line carries days, a mileage line carries kilometres, and
 * `app.price_expense_line` resolves the effective-dated rate and overwrites
 * whatever amount arrived with the row. Nothing here multiplies a rate by a
 * quantity: a figure computed in TypeScript would silently disagree with the
 * rate table the moment a rate changed, and would let a claimant choose their
 * own rate by choosing their own arithmetic.
 *
 * **Rates are effective-dated configuration with a source and an approver**,
 * for the same reason statutory payroll rates are (ADR-015). A new version is
 * inserted and the previous one is closed the day before, so a claim already
 * priced keeps the rate it was priced at.
 *
 * **A claim is money paid to a person**, so the controls mirror payroll.
 * `decide_expense_claim` refuses approval by the claimant, approval with any
 * line unreviewed, and approval where a category that requires a receipt has
 * none attached. Those refusals are surfaced verbatim — re-checking them here
 * would race with whoever is reviewing the last line.
 */

const EXPENSES_PATH = "/expenses";
const RATES_PATH = "/expenses/rates";
const MY_EXPENSES_PATH = "/my/expenses";

function claimPath(claimId: string): string {
  return `/expenses/${claimId}`;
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

/** Mirrors the several permissions RLS admits for a single table. */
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

/**
 * Claiming for yourself needs `expenses.claim`; raising something on somebody
 * else's behalf needs `expenses.manage`. RLS says the same thing, so this
 * fails early with a sentence rather than late with an empty result.
 */
async function requireClaimantOrManager(
  employeeId: string,
  companyId: string,
): Promise<{ isOwn: boolean }> {
  const ownEmployeeId = await currentEmployeeId();
  if (ownEmployeeId !== null && ownEmployeeId === employeeId) {
    await requirePermissionInCompany(PERMISSIONS.EXPENSES_CLAIM, companyId);
    return { isOwn: true };
  }
  await requirePermissionInCompany(PERMISSIONS.EXPENSES_MANAGE, companyId);
  return { isOwn: false };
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

function optionalNumber(min: number, max: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? Number(value) : null))
    .refine(
      (value) => value === null || (Number.isFinite(value) && value >= min && value <= max),
      { message: `Enter a number between ${min} and ${max}.` },
    );
}

function requiredNumber(min: number, max: number) {
  return z
    .string()
    .trim()
    .transform((value) => Number(value))
    .refine((value) => Number.isFinite(value) && value >= min && value <= max, {
      message: `Enter a number between ${min} and ${max}.`,
    });
}

const currencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine((value) => /^[A-Z]{3}$/.test(value), {
    message: "Use a three-letter currency code.",
  });

const optionalCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || /^[A-Z]{3}$/.test(value), {
    message: "Use a three-letter currency code.",
  });

const DESTINATION_TYPES = ["domestic", "regional", "international"] as const;
const VEHICLE_TYPES = [
  "private_car",
  "company_car",
  "motorcycle",
  "bicycle",
  "other",
] as const;
const LINE_TYPES = ["receipt", "per_diem", "mileage", "other"] as const;

/** The day before a date-only string — how a rate version is closed. */
function dayBefore(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Rates — data, not code
// ---------------------------------------------------------------------------

const perDiemRateSchema = z.object({
  company_id: uuidSchema,
  destination_type: z.enum(DESTINATION_TYPES),
  destination: optionalText(120),
  grade_id: optionalUuid,
  daily_amount: requiredNumber(0, 100_000),
  currency_code: currencyCode,
  accommodation_provided_amount: optionalNumber(0, 100_000),
  meals_provided_amount: optionalNumber(0, 100_000),
  effective_from: requiredDate,
  source_reference: z
    .string()
    .trim()
    .min(5, "Record where this figure came from — who approved it and when.")
    .max(300),
});

/**
 * Add a new effective-dated per diem rate.
 *
 * The previous open version for the same destination type and grade is closed
 * the day before, so a claim already priced keeps the rate it was priced at.
 * The source reference is required for the same reason it is on statutory
 * payroll rates: a subsistence figure with no provenance is somebody's guess,
 * and it is being paid to people.
 */
export async function savePerDiemRateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(perDiemRateSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.EXPENSES_MANAGE, input.company_id);

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    let currentQuery = supabase
      .from("per_diem_rates")
      .select("id, effective_from")
      .eq("company_id", input.company_id)
      .eq("destination_type", input.destination_type)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    currentQuery = input.grade_id
      ? currentQuery.eq("grade_id", input.grade_id)
      : currentQuery.is("grade_id", null);
    const { data: current } = await currentQuery;
    const previous = current?.[0];

    if (previous && previous.effective_from >= input.effective_from) {
      return fail(
        "CONFLICT",
        `A version already runs from ${previous.effective_from}; use a later effective date.`,
      );
    }

    const { error } = await supabase.from("per_diem_rates").insert({
      company_id: input.company_id,
      destination_type: input.destination_type,
      destination: input.destination,
      grade_id: input.grade_id,
      daily_amount: input.daily_amount,
      currency_code: input.currency_code,
      accommodation_provided_amount: input.accommodation_provided_amount,
      meals_provided_amount: input.meals_provided_amount,
      effective_from: input.effective_from,
      source_reference: input.source_reference,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
    });
    if (error) return sqlFail(error);

    if (previous) {
      const { error: closeError } = await supabase
        .from("per_diem_rates")
        .update({ effective_to: dayBefore(input.effective_from) })
        .eq("id", previous.id);
      if (closeError) return sqlFail(closeError);
    }

    await writeAudit({
      action: "expenses.per_diem_rate_created",
      entityType: "per_diem_rates",
      companyId: input.company_id,
      newValues: {
        destination_type: input.destination_type,
        daily_amount: input.daily_amount,
        currency_code: input.currency_code,
        effective_from: input.effective_from,
        source: input.source_reference,
      },
    });

    revalidatePath(RATES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const mileageRateSchema = z.object({
  company_id: uuidSchema,
  vehicle_type: z.enum(VEHICLE_TYPES),
  engine_size_cc: optionalNumber(0, 10_000),
  rate_per_km: requiredNumber(0, 1_000),
  currency_code: currencyCode,
  threshold_km: optionalNumber(0, 1_000_000),
  rate_above_threshold: optionalNumber(0, 1_000),
  effective_from: requiredDate,
  source_reference: z
    .string()
    .trim()
    .min(5, "Record where this figure came from — who approved it and when.")
    .max(300),
});

/**
 * Add a new effective-dated mileage rate.
 *
 * The taper is part of the rate, not a rule in code: everything up to
 * `threshold_km` is paid at the headline rate and the remainder at
 * `rate_above_threshold`, and `app.price_expense_line` does that arithmetic.
 */
export async function saveMileageRateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(mileageRateSchema, formDataToObject(formData));
    if (input.rate_above_threshold !== null && input.threshold_km === null) {
      return fail(
        "VALIDATION_ERROR",
        "A tapered rate needs the distance at which the taper starts.",
      );
    }
    await requirePermissionInCompany(PERMISSIONS.EXPENSES_MANAGE, input.company_id);

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    const { data: current } = await supabase
      .from("mileage_rates")
      .select("id, effective_from")
      .eq("company_id", input.company_id)
      .eq("vehicle_type", input.vehicle_type)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    const previous = current?.[0];

    if (previous && previous.effective_from >= input.effective_from) {
      return fail(
        "CONFLICT",
        `A version already runs from ${previous.effective_from}; use a later effective date.`,
      );
    }

    const { error } = await supabase.from("mileage_rates").insert({
      company_id: input.company_id,
      vehicle_type: input.vehicle_type,
      engine_size_cc: input.engine_size_cc,
      rate_per_km: input.rate_per_km,
      currency_code: input.currency_code,
      threshold_km: input.threshold_km,
      rate_above_threshold: input.rate_above_threshold,
      effective_from: input.effective_from,
      source_reference: input.source_reference,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
    });
    if (error) return sqlFail(error);

    if (previous) {
      const { error: closeError } = await supabase
        .from("mileage_rates")
        .update({ effective_to: dayBefore(input.effective_from) })
        .eq("id", previous.id);
      if (closeError) return sqlFail(closeError);
    }

    await writeAudit({
      action: "expenses.mileage_rate_created",
      entityType: "mileage_rates",
      companyId: input.company_id,
      newValues: {
        vehicle_type: input.vehicle_type,
        rate_per_km: input.rate_per_km,
        currency_code: input.currency_code,
        effective_from: input.effective_from,
        source: input.source_reference,
      },
    });

    revalidatePath(RATES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const categorySchema = z.object({
  category_id: optionalUuid,
  company_id: uuidSchema,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Give the category a short code.")
    .max(20)
    .regex(/^[A-Z0-9_-]+$/, "Use only letters, numbers, hyphens and underscores."),
  name: z.string().trim().min(2, "Name the category.").max(120),
  description: optionalText(500),
  requires_receipt: checkbox,
  receipt_threshold: optionalNumber(0, 1_000_000),
  max_per_claim: optionalNumber(0, 10_000_000),
  gl_account: optionalText(40),
  is_taxable: checkbox,
  is_archived: checkbox,
});

/**
 * Create or amend an expense category.
 *
 * `requires_receipt` and `receipt_threshold` are enforced at approval by
 * `decide_expense_claim`, not here — the check has to run against the lines as
 * they stand at the moment of approval.
 */
export async function saveExpenseCategoryAction(
  _prev: ActionResult<{ categoryId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ categoryId: string }>> {
  try {
    const input = parseOrThrow(categorySchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.EXPENSES_MANAGE, input.company_id);

    const supabase = await getServerSupabase();
    const values = {
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      description: input.description,
      requires_receipt: input.requires_receipt,
      receipt_threshold: input.receipt_threshold,
      max_per_claim: input.max_per_claim,
      gl_account: input.gl_account,
      is_taxable: input.is_taxable,
      is_archived: input.is_archived,
    };

    let categoryId = input.category_id;
    if (categoryId) {
      const { error } = await supabase
        .from("expense_categories")
        .update(values)
        .eq("id", categoryId);
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another category already uses that code.");
        }
        return sqlFail(error);
      }
    } else {
      categoryId = crypto.randomUUID();
      const { error } = await supabase
        .from("expense_categories")
        .insert({ id: categoryId, ...values });
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "A category with that code already exists.");
        }
        return sqlFail(error);
      }
    }

    await writeAudit({
      action: input.category_id
        ? "expenses.category_updated"
        : "expenses.category_created",
      entityType: "expense_categories",
      entityId: categoryId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        requires_receipt: input.requires_receipt,
      },
    });

    revalidatePath(RATES_PATH);
    revalidatePath(EXPENSES_PATH);
    return ok({ categoryId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Travel requests and advances
// ---------------------------------------------------------------------------

const travelRequestSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  purpose: z
    .string()
    .trim()
    .min(5, "Say what the trip is for.")
    .max(500),
  destination: z.string().trim().min(2, "Where is the trip to?").max(150),
  destination_type: z.enum(DESTINATION_TYPES),
  depart_on: requiredDate,
  return_on: requiredDate,
  transport_mode: optionalText(80),
  accommodation_required: checkbox,
  accommodation_provided: checkbox,
  meals_provided: checkbox,
  estimated_cost: optionalNumber(0, 10_000_000),
  currency_code: optionalCurrency,
});

/**
 * Raise a travel request.
 *
 * `destination_type`, `accommodation_provided` and `meals_provided` are not
 * paperwork: a per diem line on a claim linked to this trip is priced from
 * them, so a trip recorded as domestic with meals laid on pays the reduced
 * rate without anybody having to remember to apply it.
 */
export async function createTravelRequestAction(
  _prev: ActionResult<{ travelRequestId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ travelRequestId: string }>> {
  try {
    const input = parseOrThrow(travelRequestSchema, formDataToObject(formData));
    if (input.return_on < input.depart_on) {
      return fail("VALIDATION_ERROR", "A trip cannot end before it starts.");
    }
    await requireClaimantOrManager(input.employee_id, input.company_id);

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    // The reference comes from the company's numbering sequence, so two people
    // raising a request at the same moment cannot collide on it.
    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: input.company_id,
      p_entity: "travel_request",
    });

    const travelRequestId = crypto.randomUUID();
    const { error } = await supabase.from("travel_requests").insert({
      id: travelRequestId,
      company_id: input.company_id,
      reference: allocated ? `TR-${new Date().getFullYear()}-${allocated}` : null,
      employee_id: input.employee_id,
      purpose: input.purpose,
      destination: input.destination,
      destination_type: input.destination_type,
      depart_on: input.depart_on,
      return_on: input.return_on,
      transport_mode: input.transport_mode,
      accommodation_required: input.accommodation_required,
      accommodation_provided: input.accommodation_provided,
      meals_provided: input.meals_provided,
      estimated_cost: input.estimated_cost,
      currency_code: input.currency_code,
      status: "submitted",
      submitted_at: new Date().toISOString(),
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "expenses.travel_request_created",
      entityType: "travel_requests",
      entityId: travelRequestId,
      companyId: input.company_id,
      newValues: {
        destination: input.destination,
        destination_type: input.destination_type,
        depart_on: input.depart_on,
        return_on: input.return_on,
      },
    });

    revalidatePath(MY_EXPENSES_PATH);
    revalidatePath(EXPENSES_PATH);
    return ok({ travelRequestId });
  } catch (err) {
    return toActionResult(err);
  }
}

const advanceSchema = z.object({
  travel_request_id: uuidSchema,
  amount: requiredNumber(0.01, 10_000_000),
  currency_code: currencyCode,
});

/**
 * Ask for money up front against an approved trip.
 *
 * An advance is not a payment: it is accounted for afterwards, and whatever is
 * not spent comes back. The claim's `advance_offset` is what nets it off, so
 * the advance is recorded against the trip rather than against a claim that may
 * not exist yet.
 */
export async function requestTravelAdvanceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(advanceSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: trip } = await supabase
      .from("travel_requests")
      .select("id, company_id, employee_id, reference, status")
      .eq("id", input.travel_request_id)
      .maybeSingle();
    if (!trip) return fail("NOT_FOUND", "Travel request not found.");
    if (trip.status === "rejected" || trip.status === "cancelled") {
      return fail("CONFLICT", "This trip is not going ahead, so no advance can be drawn.");
    }
    await requireClaimantOrManager(trip.employee_id, trip.company_id);

    const { error } = await supabase.from("travel_advances").insert({
      company_id: trip.company_id,
      travel_request_id: trip.id,
      employee_id: trip.employee_id,
      amount: input.amount,
      currency_code: input.currency_code,
      status: "requested",
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "expenses.travel_advance_requested",
      entityType: "travel_advances",
      entityId: trip.id,
      companyId: trip.company_id,
      newValues: {
        reference: trip.reference,
        amount: input.amount,
        currency_code: input.currency_code,
      },
    });

    revalidatePath(MY_EXPENSES_PATH);
    revalidatePath(EXPENSES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

const claimSchema = z.object({
  company_id: uuidSchema,
  employee_id: uuidSchema,
  travel_request_id: optionalUuid,
  title: z.string().trim().min(3, "Give the claim a title.").max(150),
  claim_period_start: optionalDate,
  claim_period_end: optionalDate,
  currency_code: currencyCode,
});

/**
 * Open a claim. It starts as a draft with no lines and no totals — the totals
 * follow the lines through `app.sync_expense_claim_totals` and are never typed
 * in.
 */
export async function createExpenseClaimAction(
  _prev: ActionResult<{ claimId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ claimId: string }>> {
  try {
    const input = parseOrThrow(claimSchema, formDataToObject(formData));
    if (
      input.claim_period_start !== null &&
      input.claim_period_end !== null &&
      input.claim_period_end < input.claim_period_start
    ) {
      return fail("VALIDATION_ERROR", "The claim period cannot end before it starts.");
    }
    await requireClaimantOrManager(input.employee_id, input.company_id);

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: input.company_id,
      p_entity: "expense_claim",
    });

    const claimId = crypto.randomUUID();
    const { error } = await supabase.from("expense_claims").insert({
      id: claimId,
      company_id: input.company_id,
      reference: allocated ? `EXP-${new Date().getFullYear()}-${allocated}` : null,
      employee_id: input.employee_id,
      travel_request_id: input.travel_request_id,
      title: input.title,
      claim_period_start: input.claim_period_start,
      claim_period_end: input.claim_period_end,
      currency_code: input.currency_code,
      status: "draft",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "expenses.claim_created",
      entityType: "expense_claims",
      entityId: claimId,
      companyId: input.company_id,
      newValues: { title: input.title, currency_code: input.currency_code },
    });

    revalidatePath(MY_EXPENSES_PATH);
    revalidatePath(EXPENSES_PATH);
    return ok({ claimId });
  } catch (err) {
    return toActionResult(err);
  }
}

const lineSchema = z.object({
  claim_id: uuidSchema,
  category_id: uuidSchema,
  line_type: z.enum(LINE_TYPES),
  expense_date: requiredDate,
  description: z.string().trim().min(3, "Say what this line is for.").max(500),
  merchant: optionalText(150),
  /** Receipt and other lines only — per diem and mileage are priced by the database. */
  amount_claimed: optionalNumber(0, 10_000_000),
  currency_code: optionalCurrency,
  exchange_rate: optionalNumber(0.000001, 1_000_000),
  per_diem_days: optionalNumber(0.5, 366),
  distance_km: optionalNumber(0.1, 100_000),
  vehicle_type: z.enum(VEHICLE_TYPES).optional(),
  journey_from: optionalText(150),
  journey_to: optionalText(150),
  receipt_document_id: optionalUuid,
});

/**
 * Add a line to a draft claim.
 *
 * For a per diem line this sends the number of days, and for a mileage line the
 * distance; `amount_claimed` is sent as zero and `app.price_expense_line`
 * overwrites it from the rate in force on the line's date. That is the whole
 * point of the trigger, so no amount is accepted from the form for those types
 * even if one arrives.
 *
 * The vehicle type is written to `vehicle_registration`, which is the column
 * the pricing function reads when it resolves the mileage rate; anything that
 * does not name a configured vehicle type falls back to the private car rate.
 *
 * Duplicate detection runs here as a trigger and sets a flag. It is a warning
 * for whoever reviews the claim, never a refusal — two identical taxi fares on
 * one day are ordinary.
 */
export async function addExpenseLineAction(
  _prev: ActionResult<{ lineId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ lineId: string }>> {
  try {
    const input = parseOrThrow(lineSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: claim } = await supabase
      .from("expense_claims")
      .select("id, company_id, employee_id, currency_code, status")
      .eq("id", input.claim_id)
      .maybeSingle();
    if (!claim) return fail("NOT_FOUND", "Claim not found.");
    if (claim.status !== "draft") {
      return fail(
        "CONFLICT",
        "Lines can only be added while the claim is a draft. A submitted claim is changed by the reviewer's per-line decisions.",
      );
    }
    await requireClaimantOrManager(claim.employee_id, claim.company_id);

    if (input.line_type === "per_diem" && input.per_diem_days === null) {
      return fail("VALIDATION_ERROR", "A per diem line needs the number of days.");
    }
    if (input.line_type === "mileage" && input.distance_km === null) {
      return fail("VALIDATION_ERROR", "A mileage line needs the distance travelled.");
    }
    const pricedByDatabase =
      input.line_type === "per_diem" || input.line_type === "mileage";
    if (!pricedByDatabase && (input.amount_claimed === null || input.amount_claimed <= 0)) {
      return fail("VALIDATION_ERROR", "Enter the amount spent.");
    }

    const lineId = crypto.randomUUID();
    const { error } = await supabase.from("expense_lines").insert({
      id: lineId,
      claim_id: input.claim_id,
      category_id: input.category_id,
      line_type: input.line_type,
      expense_date: input.expense_date,
      description: input.description,
      merchant: input.merchant,
      // Zero is a placeholder for the priced types: the trigger replaces it
      // along with the currency before the row is written.
      amount_claimed: pricedByDatabase ? 0 : (input.amount_claimed ?? 0),
      currency_code: pricedByDatabase
        ? claim.currency_code
        : (input.currency_code ?? claim.currency_code),
      exchange_rate: pricedByDatabase ? null : input.exchange_rate,
      per_diem_days: input.line_type === "per_diem" ? input.per_diem_days : null,
      distance_km: input.line_type === "mileage" ? input.distance_km : null,
      vehicle_registration:
        input.line_type === "mileage" ? (input.vehicle_type ?? "private_car") : null,
      journey_from: input.line_type === "mileage" ? input.journey_from : null,
      journey_to: input.line_type === "mileage" ? input.journey_to : null,
      receipt_document_id: input.receipt_document_id,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "expenses.line_added",
      entityType: "expense_lines",
      entityId: lineId,
      companyId: claim.company_id,
      newValues: {
        claim_id: input.claim_id,
        line_type: input.line_type,
        expense_date: input.expense_date,
      },
    });

    revalidatePath(claimPath(input.claim_id));
    revalidatePath(MY_EXPENSES_PATH);
    return ok({ lineId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Read back a line the moment after it was written.
 *
 * `app.price_expense_line` overwrites the amount and the currency on a per diem
 * or mileage line from the rate in force on its date, so the only honest way to
 * tell the claimant what the line is worth is to ask the database what it
 * actually wrote. Nothing here multiplies a rate by a quantity — that is the
 * whole reason the trigger exists.
 */
export async function readPricedExpenseLineAction(lineId: string): Promise<
  ActionResult<{
    lineType: string;
    amountClaimed: number;
    amountInClaimCurrency: number | null;
    currencyCode: string;
    perDiemDays: number | null;
    distanceKm: number | null;
  }>
> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, lineId);

    const supabase = await getServerSupabase();
    const { data: line, error } = await supabase
      .from("expense_lines")
      .select(
        "line_type, amount_claimed, amount_in_claim_currency, currency_code, per_diem_days, distance_km",
      )
      .eq("id", lineId)
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!line) return fail("NOT_FOUND", "Expense line not found.");

    return ok({
      lineType: line.line_type,
      amountClaimed: Number(line.amount_claimed),
      amountInClaimCurrency:
        line.amount_in_claim_currency === null
          ? null
          : Number(line.amount_in_claim_currency),
      currencyCode: line.currency_code,
      perDiemDays: line.per_diem_days === null ? null : Number(line.per_diem_days),
      distanceKm: line.distance_km === null ? null : Number(line.distance_km),
    });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Send a draft claim for approval.
 *
 * A claim with no lines is refused here rather than being sent on to a reviewer
 * who has nothing to review.
 */
export async function submitExpenseClaimAction(claimId: string): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, claimId);
    const supabase = await getServerSupabase();

    const { data: claim } = await supabase
      .from("expense_claims")
      .select("id, company_id, employee_id, reference, status, total_claimed")
      .eq("id", claimId)
      .maybeSingle();
    if (!claim) return fail("NOT_FOUND", "Claim not found.");
    if (claim.status !== "draft") {
      return fail("CONFLICT", "Only a draft claim can be submitted.");
    }
    await requireClaimantOrManager(claim.employee_id, claim.company_id);

    const { count } = await supabase
      .from("expense_lines")
      .select("id", { count: "exact", head: true })
      .eq("claim_id", claimId);
    if ((count ?? 0) === 0) {
      return fail("VALIDATION_ERROR", "Add at least one line before submitting the claim.");
    }

    const ctx = await getAccessContext();
    const { error } = await supabase
      .from("expense_claims")
      .update({
        status: "submitted",
        submitted_at: new Date().toISOString(),
        submitted_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .eq("id", claimId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "expenses.claim_submitted",
      entityType: "expense_claims",
      entityId: claimId,
      companyId: claim.company_id,
      previousValues: { status: claim.status },
      newValues: {
        status: "submitted",
        reference: claim.reference,
        total_claimed: claim.total_claimed,
      },
    });

    revalidatePath(claimPath(claimId));
    revalidatePath(MY_EXPENSES_PATH);
    revalidatePath(EXPENSES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const reviewLineSchema = z.object({
  line_id: uuidSchema,
  amount_approved: requiredNumber(0, 10_000_000),
  review_note: optionalText(1000),
});

/**
 * Review one line: decide what of it is payable.
 *
 * Approving less than was claimed is a normal outcome and needs no ceremony,
 * but it does need a note, so the claimant can see why. Every line must carry
 * an `amount_approved` before the claim can be approved at all — that is
 * enforced by `decide_expense_claim`, which counts them at the moment of
 * approval rather than trusting a count taken here.
 */
export async function reviewExpenseLineAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(reviewLineSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: line } = await supabase
      .from("expense_lines")
      .select("id, claim_id, amount_claimed, amount_in_claim_currency, amount_approved")
      .eq("id", input.line_id)
      .maybeSingle();
    if (!line) return fail("NOT_FOUND", "Expense line not found.");

    const { data: claim } = await supabase
      .from("expense_claims")
      .select("id, company_id, employee_id, status")
      .eq("id", line.claim_id)
      .maybeSingle();
    if (!claim) return fail("NOT_FOUND", "Claim not found.");
    await requireAnyInCompany(
      [PERMISSIONS.EXPENSES_APPROVE, PERMISSIONS.EXPENSES_MANAGE],
      claim.company_id,
    );

    if (claim.status !== "submitted" && claim.status !== "under_review") {
      return fail(
        "CONFLICT",
        `Only a submitted claim can be reviewed (this one is ${claim.status.replaceAll("_", " ")}).`,
      );
    }

    const claimed = Number(line.amount_in_claim_currency ?? line.amount_claimed);
    if (Number.isFinite(claimed) && input.amount_approved > claimed) {
      return fail(
        "VALIDATION_ERROR",
        "You cannot approve more than was claimed on the line.",
      );
    }
    if (input.amount_approved < claimed && !input.review_note) {
      return fail(
        "VALIDATION_ERROR",
        "Approving less than was claimed needs a note the claimant can read.",
      );
    }

    const { error } = await supabase
      .from("expense_lines")
      .update({
        amount_approved: input.amount_approved,
        review_note: input.review_note,
      })
      .eq("id", input.line_id);
    if (error) return sqlFail(error);

    // Somebody is working through it; the status should say so.
    if (claim.status === "submitted") {
      const { error: statusError } = await supabase
        .from("expense_claims")
        .update({ status: "under_review" })
        .eq("id", claim.id);
      if (statusError) return sqlFail(statusError);
    }

    await writeAudit({
      action: "expenses.line_reviewed",
      entityType: "expense_lines",
      entityId: input.line_id,
      companyId: claim.company_id,
      previousValues: { amount_approved: line.amount_approved },
      newValues: { amount_approved: input.amount_approved },
      reason: input.review_note,
    });

    revalidatePath(claimPath(claim.id));
    revalidatePath(EXPENSES_PATH);
    revalidatePath(MY_EXPENSES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve, reject or pay a claim.
 *
 * Everything that matters here is decided by `decide_expense_claim`: it refuses
 * an approval by the claimant, an approval with any line unreviewed, an
 * approval where a category that requires a receipt has none attached, and a
 * rejection with no reason. Its messages are passed back untouched — they say
 * exactly what is wrong, and re-deriving them here would race with whoever is
 * reviewing the last line.
 */
export async function decideClaimAction(
  claimId: string,
  action: "approve" | "reject" | "pay",
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    parseOrThrow(uuidSchema, claimId);
    const trimmed = note?.trim();

    const supabase = await getServerSupabase();
    const { data: claim } = await supabase
      .from("expense_claims")
      .select("id, company_id, reference, status, total_claimed")
      .eq("id", claimId)
      .maybeSingle();
    if (!claim) return fail("NOT_FOUND", "Claim not found.");

    // Releasing money for payment is a different act from approving it, and a
    // different permission. The database re-checks both.
    await requirePermissionInCompany(
      action === "pay" ? PERMISSIONS.EXPENSES_PAY : PERMISSIONS.EXPENSES_APPROVE,
      claim.company_id,
    );

    if (action === "reject" && (!trimmed || trimmed.length < 5)) {
      return fail("VALIDATION_ERROR", "A rejection must record a reason.");
    }
    if (action === "pay" && (!trimmed || trimmed.length < 3)) {
      return fail("VALIDATION_ERROR", "Record the bank payment reference.");
    }

    const { data, error } = await supabase.rpc("decide_expense_claim", {
      p_claim: claimId,
      p_action: action,
      p_note: trimmed && trimmed.length > 0 ? trimmed : undefined,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: `expenses.claim_${action}d`,
      entityType: "expense_claims",
      entityId: claimId,
      companyId: claim.company_id,
      previousValues: { status: claim.status },
      newValues: {
        status: (data as string | null) ?? action,
        reference: claim.reference,
        total_claimed: claim.total_claimed,
      },
      reason: trimmed ?? null,
    });

    revalidatePath(claimPath(claimId));
    revalidatePath(EXPENSES_PATH);
    revalidatePath(MY_EXPENSES_PATH);
    return ok({ status: (data as string | null) ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}
