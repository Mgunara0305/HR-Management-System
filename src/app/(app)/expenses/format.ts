/**
 * Presentation helpers for travel and expenses.
 *
 * Three things are deliberate here.
 *
 * A per diem or mileage line is labelled with what the claimant actually
 * supplied — days, or kilometres — and never with an editable amount. The
 * amount belongs to `app.price_expense_line`, and a form that offered to type
 * one would be offering to choose the rate.
 *
 * A rate whose source reference still says PLACEHOLDER is treated as a defect,
 * not as configuration. It is a development figure that nobody approved, and
 * anything priced from it is wrong in a way that only shows up in somebody's
 * pay.
 *
 * A suspected duplicate is shown as a question for the reviewer rather than as
 * an accusation. Two identical taxi fares on one day are ordinary; the flag
 * exists so a person looks, not so the system decides.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

/**
 * A label and the tone it reads in, as declared by a style map below.
 */
export interface ToneStyle {
  label: string;
  tone: StatusTone;
}

/**
 * A resolved style, ready to spread into `<StatusBadge {...style} />`.
 *
 * These maps used to carry a shadcn `variant` plus a literal Tailwind class
 * such as `bg-emerald-600 text-white dark:bg-emerald-700`. Those are fixed
 * palette values: they ignore the theme, and unlike the reserved `--status-*`
 * pairs they were never checked for contrast or colour vision deficiency.
 *
 * The raw `status` rides along so the badge can pick a more specific icon for
 * values like `draft` or `cancelled`, and so a call site cannot pair one
 * status with another's label.
 */
export interface BadgeStyle extends ToneStyle {
  status: string;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

/** "1 claim" / "2 claims" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;
const currencyFormatters = new Map<string, Intl.NumberFormat>();

function currencyFormatter(currency: string): Intl.NumberFormat | null {
  const code = (currency ?? "").toUpperCase();
  if (!CURRENCY_PATTERN.test(code)) return null;
  const cached = currencyFormatters.get(code);
  if (cached) return cached;
  try {
    const formatter = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    currencyFormatters.set(code, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/**
 * Format a money amount. `numeric` columns arrive from PostgREST as strings, so
 * both shapes are accepted, and a line nobody has reviewed renders as an
 * em-dash rather than as zero — "nothing approved yet" and "zero approved" are
 * different answers.
 */
export function formatMoney(
  value: number | string | null | undefined,
  currency: string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const formatter = currencyFormatter(currency ?? "");
  if (formatter) return formatter.format(amount);
  return `${(currency ?? "").toUpperCase()} ${amount.toFixed(2)}`.trim();
}

/** A rate per kilometre carries four decimals; money rounding would hide it. */
export function formatRate(
  value: number | string | null | undefined,
  currency: string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return `${(currency ?? "").toUpperCase()} ${amount.toFixed(4)}`.trim();
}

export function formatQuantity(
  value: number | string | null | undefined,
  suffix: string,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const rendered = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return `${rendered} ${suffix}`;
}

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

/**
 * A rate that still carries a development placeholder as its provenance.
 * Nothing should be reimbursed against one.
 */
export function isPlaceholderSource(source: string | null | undefined): boolean {
  return (source ?? "").toUpperCase().includes("PLACEHOLDER");
}

export const PLACEHOLDER_WARNING =
  "This rate is a development placeholder. It is not an approved figure, and anything priced from it will be wrong. Replace it with an authorised rate — carrying its real source and approver — before anybody is reimbursed against it.";

export const DESTINATION_TYPE_OPTIONS = [
  { value: "domestic", label: "Domestic" },
  { value: "regional", label: "Regional" },
  { value: "international", label: "International" },
] as const;

export const VEHICLE_TYPE_OPTIONS = [
  { value: "private_car", label: "Private car" },
  { value: "company_car", label: "Company car" },
  { value: "motorcycle", label: "Motorcycle" },
  { value: "bicycle", label: "Bicycle" },
  { value: "other", label: "Other" },
] as const;

/** "From 1 Jan 2026" / "1 Jan 2026 – 31 Mar 2026" */
export function effectiveWindow(from: string, to: string | null): string {
  return to === null
    ? `From ${formatDate(from)}`
    : `${formatDate(from)} – ${formatDate(to)}`;
}

export function rateIsCurrent(from: string, to: string | null): boolean {
  const today = todayIso();
  return from <= today && (to === null || to >= today);
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

const CLAIM_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Awaiting review", tone: "warn" },
  under_review: { label: "Under review", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  partially_approved: { label: "Partly approved", tone: "warn" },
  rejected: { label: "Rejected", tone: "critical" },
  paid: { label: "Paid", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function claimStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(CLAIM_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

/** Statuses where a reviewer can still change what is payable. */
export const REVIEWABLE_CLAIM_STATUSES = ["submitted", "under_review"] as const;

export function isReviewable(status: string): boolean {
  return (REVIEWABLE_CLAIM_STATUSES as readonly string[]).includes(status);
}

export const PAYABLE_CLAIM_STATUSES = ["approved", "partially_approved"] as const;

export function isPayable(status: string): boolean {
  return (PAYABLE_CLAIM_STATUSES as readonly string[]).includes(status);
}

/** Claims a queue should show first: somebody is waiting on them. */
export function claimQueueRank(status: string): number {
  const order = [
    "submitted",
    "under_review",
    "approved",
    "partially_approved",
    "draft",
    "paid",
    "rejected",
    "cancelled",
  ];
  const index = order.indexOf(status);
  return index === -1 ? order.length : index;
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

/**
 * What each kind of line asks the claimant for. `pricedByDatabase` is the flag
 * every form in this module reads: it is what stops an amount field appearing
 * for per diem and mileage.
 */
export const LINE_TYPE_OPTIONS = [
  {
    value: "receipt",
    label: "Receipt — something you paid for",
    pricedByDatabase: false,
    hint: "Enter what you actually spent, and attach the receipt where the category requires one.",
  },
  {
    value: "per_diem",
    label: "Per diem — subsistence for days away",
    pricedByDatabase: true,
    hint: "Enter the number of days. The amount comes from the per diem rate in force on the date, resolved by the database.",
  },
  {
    value: "mileage",
    label: "Mileage — distance in your own vehicle",
    pricedByDatabase: true,
    hint: "Enter the distance. The amount comes from the mileage rate in force on the date, including any taper.",
  },
  {
    value: "other",
    label: "Something else",
    pricedByDatabase: false,
    hint: "Enter the amount and say what it was for.",
  },
] as const;

export function lineTypeLabel(value: string): string {
  switch (value) {
    case "receipt":
      return "Receipt";
    case "per_diem":
      return "Per diem";
    case "mileage":
      return "Mileage";
    default:
      return titleise(value);
  }
}

/**
 * A line type is not a status — nothing here is good or bad news.
 *
 * The distinction worth drawing is where the amount came from. Per diem and
 * mileage are priced by the database from an effective-dated rate, so the
 * figure is not the claimant's to choose; a receipt line is whatever was spent
 * and needs the receipt behind it. Those two get the informational tone and a
 * receipt stays neutral, which is the same split `isPricedByDatabase` makes.
 */
export function lineTypeStyle(value: string): BadgeStyle {
  switch (value) {
    case "per_diem":
      return { status: value, label: "Per diem", tone: "info" };
    case "mileage":
      return { status: value, label: "Mileage", tone: "info" };
    case "receipt":
      return { status: value, label: "Receipt", tone: "neutral" };
    default:
      return { status: value, label: titleise(value), tone: "neutral" };
  }
}

/** True for the line types the database prices from an effective-dated rate. */
export function isPricedByDatabase(lineType: string): boolean {
  return lineType === "per_diem" || lineType === "mileage";
}

/** How a priced line explains its own figure, without recomputing it. */
export function pricingBasis(line: {
  line_type: string;
  per_diem_days: number | string | null;
  distance_km: number | string | null;
  vehicle_registration: string | null;
}): string | null {
  if (line.line_type === "per_diem") {
    return `${formatQuantity(line.per_diem_days, "days")} at the per diem rate the database resolved`;
  }
  if (line.line_type === "mileage") {
    const vehicle =
      VEHICLE_TYPE_OPTIONS.find(
        (option) => option.value === line.vehicle_registration,
      )?.label ?? "Private car";
    return `${formatQuantity(line.distance_km, "km")} · ${vehicle} · priced from the mileage rate`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Travel
// ---------------------------------------------------------------------------

const TRAVEL_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  rejected: { label: "Rejected", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  completed: { label: "Completed", tone: "good" },
  acquitted: { label: "Acquitted", tone: "good" },
};

export function travelStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(TRAVEL_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

const ADVANCE_STATUS_STYLES: Record<string, ToneStyle> = {
  requested: { label: "Requested", tone: "warn" },
  approved: { label: "Approved", tone: "info" },
  paid: { label: "Paid to you", tone: "info" },
  acquitted: { label: "Accounted for", tone: "good" },
  partially_acquitted: { label: "Partly accounted for", tone: "warn" },
  refund_due: { label: "Refund due", tone: "critical" },
  recovered: { label: "Recovered", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function advanceStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(ADVANCE_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

/** Trips a claim can sensibly be raised against. */
export const CLAIMABLE_TRAVEL_STATUSES = [
  "approved",
  "completed",
  "acquitted",
] as const;
