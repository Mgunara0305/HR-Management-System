/**
 * Shared payroll presentation helpers.
 *
 * Payroll is multi-currency: every amount is rendered with the currency the
 * run (or batch) itself carries, never a hard-coded symbol. Dates follow the
 * application-wide en-GB convention.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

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
    // An unknown ISO code falls back to a plain number plus the raw code.
    return null;
  }
}

/**
 * Format a money amount. `numeric` columns arrive from PostgREST as strings,
 * so both shapes are accepted.
 */
export function formatMoney(
  value: number | string | null | undefined,
  currency: string,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const formatter = currencyFormatter(currency);
  if (formatter) return formatter.format(amount);
  return `${(currency ?? "").toUpperCase()} ${amount.toFixed(2)}`.trim();
}

/** Plain en-GB number — quantities, rates, headcounts. */
export function formatQuantity(
  value: number | string | null | undefined,
  fractionDigits = 2,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

/** "12 employee" → "12 employees" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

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

/** Run status colours follow the lifecycle: draft → … → paid. */
const RUN_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  calculated: { label: "Calculated", tone: "info" },
  submitted: { label: "Submitted", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  locked: { label: "Locked", tone: "info" },
  paid: { label: "Paid", tone: "good" },
  archived: { label: "Archived", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function runStatusStyle(status: string): BadgeStyle {
  return (
    { status: status, ...(RUN_STATUS_STYLES[status] ?? { label: capitalise(humanise(status)), tone: "neutral" }) }
  );
}

const SEVERITY_STYLES: Record<string, ToneStyle> = {
  blocker: { label: "Blocker", tone: "critical" },
  warning: { label: "Warning", tone: "warn" },
  info: { label: "Info", tone: "info" },
};

export function severityStyle(severity: string): BadgeStyle {
  return (
    { status: severity, ...(SEVERITY_STYLES[severity] ?? { label: capitalise(humanise(severity)), tone: "neutral" }) }
  );
}

/** Blocker first — the order the run workspace groups exceptions in. */
export const SEVERITY_ORDER = ["blocker", "warning", "info"] as const;

export const RUN_TYPE_LABELS: Record<string, string> = {
  regular: "Regular",
  off_cycle: "Off-cycle",
  bonus: "Bonus",
  final: "Final",
  correction: "Correction",
  retroactive: "Retroactive",
};

export function runTypeLabel(runType: string): string {
  return RUN_TYPE_LABELS[runType] ?? capitalise(humanise(runType));
}

export const RUN_TYPE_OPTIONS = [
  { value: "regular", label: "Regular" },
  { value: "off_cycle", label: "Off-cycle" },
  { value: "bonus", label: "Bonus" },
  { value: "final", label: "Final" },
  { value: "correction", label: "Correction" },
  { value: "retroactive", label: "Retroactive" },
] as const;

const APPROVAL_ACTION_LABELS: Record<string, string> = {
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  locked: "Locked",
  reopened: "Reopened",
  paid: "Marked paid",
};

export function approvalActionLabel(action: string): string {
  return APPROVAL_ACTION_LABELS[action] ?? capitalise(humanise(action));
}
