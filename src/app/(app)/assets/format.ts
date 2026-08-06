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

const CONDITION_STYLES: Record<string, ToneStyle> = {
  new: { label: "New", tone: "good" },
  good: { label: "Good", tone: "good" },
  fair: { label: "Fair", tone: "info" },
  poor: { label: "Poor", tone: "warn" },
  damaged: { label: "Damaged", tone: "warn" },
  beyond_repair: { label: "Beyond repair", tone: "critical" },
};

export function conditionStyle(value: string | null | undefined): BadgeStyle {
  if (!value) return { status: "unknown", label: "Not recorded", tone: "neutral" };
  return { status: value, ...(CONDITION_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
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

const ASSET_STATUS_STYLES: Record<string, ToneStyle> = {
  available: { label: "Available", tone: "good" },
  assigned: { label: "Issued", tone: "info" },
  in_repair: { label: "In repair", tone: "warn" },
  lost: { label: "Lost", tone: "critical" },
  stolen: { label: "Stolen", tone: "critical" },
  written_off: { label: "Written off", tone: "critical" },
  disposed: { label: "Disposed", tone: "neutral" },
  retired: { label: "Retired", tone: "neutral" },
};

export function assetStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(ASSET_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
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

const ASSIGNMENT_STATUS_STYLES: Record<string, ToneStyle> = {
  issued: { label: "On issue", tone: "info" },
  returned: { label: "Returned", tone: "good" },
  lost: { label: "Lost", tone: "critical" },
  damaged: { label: "Damaged", tone: "warn" },
  written_off: { label: "Written off", tone: "critical" },
};

export function assignmentStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(ASSIGNMENT_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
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

const INCIDENT_TYPE_STYLES: Record<string, ToneStyle> = {
  loss: { label: "Lost", tone: "warn" },
  theft: { label: "Stolen", tone: "critical" },
  damage: { label: "Damaged", tone: "warn" },
  malfunction: { label: "Stopped working", tone: "neutral" },
  other: { label: "Other", tone: "neutral" },
};

export function incidentTypeStyle(value: string): BadgeStyle {
  return { status: value, ...(INCIDENT_TYPE_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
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

const RECOVERY_STYLES: Record<string, ToneStyle> = {
  undecided: { label: "Not yet decided", tone: "warn" },
  no_recovery: { label: "Nothing recovered", tone: "neutral" },
  partial_recovery: { label: "Part recovered", tone: "info" },
  full_recovery: { label: "Full cost recovered", tone: "good" },
};

export function recoveryDecisionStyle(value: string): BadgeStyle {
  return { status: value, ...(RECOVERY_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

const INCIDENT_STATUS_STYLES: Record<string, ToneStyle> = {
  open: { label: "Open", tone: "warn" },
  under_review: { label: "Under review", tone: "warn" },
  decided: { label: "Decided", tone: "info" },
  recovered: { label: "Recovered", tone: "good" },
  closed: { label: "Closed", tone: "neutral" },
  waived: { label: "Waived", tone: "neutral" },
};

export function incidentStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(INCIDENT_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

/** The minimum the database accepts as reasoning for a cost recovery. */
export const RECOVERY_REASON_MIN = 10;
