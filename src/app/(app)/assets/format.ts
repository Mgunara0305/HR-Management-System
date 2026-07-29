/**
 * Presentation helpers for the asset register.
 *
 * Two things are deliberate here.
 *
 * An assignment that has not been acknowledged is styled as unfinished rather
 * than as an error. It is not the employee's fault that a handover was
 * recorded before they confirmed it, and the register should show the gap
 * without accusing anybody of anything.
 *
 * A recovery decision of "undecided" is shown as an open question, not as a
 * blank. Whether somebody is asked to pay for a lost item is a decision that
 * has either been taken or has not, and a page that renders "—" for it hides
 * the difference.
 */

import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

/** "1 asset" / "2 assets" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Whole days from today to a date-only string; negative once it has passed. */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  const target = new Date(`${date}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  const today = new Date();
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Math.round((target - todayUtc) / 86_400_000);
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
 * Format a money amount. `numeric` columns arrive from PostgREST as strings,
 * so both shapes are accepted, and an asset with no recorded cost renders as
 * an em-dash rather than as zero.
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

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export const CONDITION_OPTIONS = [
  { value: "new", label: "New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "poor", label: "Poor" },
  { value: "damaged", label: "Damaged" },
  { value: "beyond_repair", label: "Beyond repair" },
] as const;

/** What can honestly be said about an item at the moment it is handed over. */
export const ISSUE_CONDITION_OPTIONS = [
  { value: "new", label: "New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "poor", label: "Poor" },
  { value: "damaged", label: "Damaged — already, and recorded as such" },
] as const;

const CONDITION_STYLES: Record<string, BadgeStyle> = {
  new: {
    label: "New",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  good: { label: "Good", variant: "secondary" },
  fair: { label: "Fair", variant: "outline" },
  poor: {
    label: "Poor",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  damaged: {
    label: "Damaged",
    variant: "default",
    className: "bg-orange-600 text-white dark:bg-orange-700",
  },
  beyond_repair: { label: "Beyond repair", variant: "destructive" },
};

export function conditionStyle(value: string | null | undefined): BadgeStyle {
  if (!value) return { label: "Not recorded", variant: "outline" };
  return CONDITION_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

/** Ordered as the register groups them: held, then available, then problems. */
export const ASSET_STATUS_ORDER = [
  "assigned",
  "available",
  "in_repair",
  "lost",
  "stolen",
  "written_off",
  "disposed",
  "retired",
] as const;

const ASSET_STATUS_STYLES: Record<string, BadgeStyle> = {
  available: {
    label: "Available",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  assigned: {
    label: "Issued",
    variant: "secondary",
    className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  },
  in_repair: {
    label: "In repair",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  lost: { label: "Lost", variant: "destructive" },
  stolen: { label: "Stolen", variant: "destructive" },
  written_off: { label: "Written off", variant: "destructive" },
  disposed: { label: "Disposed", variant: "outline" },
  retired: { label: "Retired", variant: "outline" },
};

export function assetStatusStyle(value: string): BadgeStyle {
  return ASSET_STATUS_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

/** Statuses where the item is neither held nor available for issue. */
export const UNAVAILABLE_ASSET_STATUSES = [
  "in_repair",
  "lost",
  "stolen",
  "written_off",
  "disposed",
  "retired",
] as const;

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------

const ASSIGNMENT_STATUS_STYLES: Record<string, BadgeStyle> = {
  issued: {
    label: "On issue",
    variant: "secondary",
    className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  },
  returned: {
    label: "Returned",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  lost: { label: "Lost", variant: "destructive" },
  damaged: {
    label: "Damaged",
    variant: "default",
    className: "bg-orange-600 text-white dark:bg-orange-700",
  },
  written_off: { label: "Written off", variant: "destructive" },
};

export function assignmentStatusStyle(value: string): BadgeStyle {
  return ASSIGNMENT_STATUS_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

/** What happened to an item when its assignment ends. */
export const RETURN_OUTCOME_OPTIONS = [
  { value: "returned", label: "Returned" },
  { value: "damaged", label: "Returned damaged" },
  { value: "lost", label: "Not returned — lost" },
  { value: "written_off", label: "Not returned — written off" },
] as const;

/** True when the outcome means the item is physically back. */
export function outcomeReturnsItem(outcome: string): boolean {
  return outcome === "returned" || outcome === "damaged";
}

// ---------------------------------------------------------------------------
// Incidents and recovery
// ---------------------------------------------------------------------------

export const INCIDENT_TYPE_OPTIONS = [
  { value: "loss", label: "Lost" },
  { value: "theft", label: "Stolen" },
  { value: "damage", label: "Damaged" },
  { value: "malfunction", label: "Stopped working" },
  { value: "other", label: "Something else" },
] as const;

const INCIDENT_TYPE_STYLES: Record<string, BadgeStyle> = {
  loss: {
    label: "Lost",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  theft: { label: "Stolen", variant: "destructive" },
  damage: {
    label: "Damaged",
    variant: "default",
    className: "bg-orange-600 text-white dark:bg-orange-700",
  },
  malfunction: { label: "Stopped working", variant: "outline" },
  other: { label: "Other", variant: "outline" },
};

export function incidentTypeStyle(value: string): BadgeStyle {
  return INCIDENT_TYPE_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

export const RECOVERY_DECISION_OPTIONS = [
  {
    value: "no_recovery",
    label: "Recover nothing",
    meaning: "The organisation carries the cost. This is the default answer, not a favour.",
  },
  {
    value: "partial_recovery",
    label: "Recover part of the cost",
    meaning: "A stated amount, no more than the estimated cost, with the reasoning recorded.",
  },
  {
    value: "full_recovery",
    label: "Recover the full cost",
    meaning: "The whole estimated cost, with the reasoning recorded.",
  },
] as const;

const RECOVERY_STYLES: Record<string, BadgeStyle> = {
  undecided: {
    label: "Not yet decided",
    variant: "outline",
    className: "border-dashed border-amber-500/70 text-amber-700 dark:text-amber-300",
  },
  no_recovery: {
    label: "Nothing recovered",
    variant: "secondary",
    className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  },
  partial_recovery: {
    label: "Part recovered",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  full_recovery: {
    label: "Full cost recovered",
    variant: "default",
    className: "bg-orange-600 text-white dark:bg-orange-700",
  },
};

export function recoveryDecisionStyle(value: string): BadgeStyle {
  return RECOVERY_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

const INCIDENT_STATUS_STYLES: Record<string, BadgeStyle> = {
  open: {
    label: "Open",
    variant: "secondary",
    className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  },
  under_review: {
    label: "Under review",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  decided: { label: "Decided", variant: "outline" },
  recovered: { label: "Recovered", variant: "outline" },
  closed: {
    label: "Closed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  waived: {
    label: "Waived",
    variant: "secondary",
    className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  },
};

export function incidentStatusStyle(value: string): BadgeStyle {
  return INCIDENT_STATUS_STYLES[value] ?? { label: titleise(value), variant: "outline" };
}

/** The minimum the database accepts as reasoning for a cost recovery. */
export const RECOVERY_REASON_MIN = 10;
