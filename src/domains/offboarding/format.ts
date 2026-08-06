/**
 * Shared offboarding presentation helpers.
 *
 * Nothing here decides anything. Whether final pay may be approved, whether a
 * case may be closed, and what the settlement totals come to are all settled in
 * SQL (`20260728000067_offboarding.sql`, `20260728000068_clearance_leave_reference.sql`);
 * these helpers only label what the database has already recorded. The option
 * lists mirror the check constraints so the UI cannot offer a value the column
 * would reject.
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
 * Format a money amount. `numeric` columns arrive from PostgREST as strings, so
 * both shapes are accepted.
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

/** Plain en-GB number — leave days, counts. */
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

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Today as YYYY-MM-DD, for date inputs. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

/**
 * A label and the tone it reads in, as declared by a domain's style map.
 */
export interface ToneStyle {
  label: string;
  tone: StatusTone;
}

/**
 * A resolved style, ready to spread into `<StatusBadge {...style} />`.
 *
 * The raw `status` rides along so the badge can still choose a more specific
 * icon for values like `draft` or `cancelled`, and so a call site cannot pair
 * one status with another's label.
 *
 * These maps used to carry a shadcn `variant` plus a literal Tailwind class
 * such as `bg-emerald-600 text-white dark:bg-emerald-700`. Those are fixed
 * palette values: they ignore the theme, and unlike the reserved `--status-*`
 * pairs they were never checked for contrast or colour vision deficiency.
 *
 * Tones are chosen per map rather than by the shared `toneOf`, which keys on
 * the word alone. That is not good enough here — `not_upheld` clears an
 * employee in discipline and rejects a complaint in grievances, and `upheld`
 * flips inside a single module: a finding upheld is critical, an appeal upheld
 * is a good outcome for the same person.
 */
export interface BadgeStyle extends ToneStyle {
  status: string;
}

function styleFor(
  map: Record<string, ToneStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { status: "unknown", label: "—", tone: "neutral" };
  const found = map[value];
  return found
    ? { status: value, ...found }
    : { status: value, label: capitalise(humanise(value)), tone: "neutral" };
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

const CASE_STATUS_STYLES: Record<string, ToneStyle> = {
  initiated: { label: "Initiated", tone: "warn" },
  in_progress: { label: "In progress", tone: "warn" },
  clearance_complete: { label: "Clearance complete", tone: "info" },
  final_pay_pending: { label: "Final pay pending", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function caseStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(CASE_STATUS_STYLES, status);
}

/** Matches the `reason` check constraint on `offboarding_cases`. */
export const REASON_OPTIONS = [
  { value: "resignation", label: "Resignation" },
  { value: "dismissal", label: "Dismissal" },
  { value: "redundancy", label: "Redundancy" },
  { value: "retirement", label: "Retirement" },
  { value: "end_of_contract", label: "End of contract" },
  { value: "death", label: "Death" },
  { value: "abscondment", label: "Abscondment" },
  { value: "mutual", label: "Mutual agreement" },
  { value: "other", label: "Other" },
] as const;

export function reasonLabel(reason: string | null | undefined): string {
  if (!reason) return "—";
  return (
    REASON_OPTIONS.find((option) => option.value === reason)?.label ??
    capitalise(humanise(reason))
  );
}

/**
 * The employment status `complete_offboarding` will set from the reason. Kept
 * in step with the CASE expression in the function so the confirm dialog can
 * say what will actually happen to the employee record.
 */
export function employmentStatusFromReason(reason: string): string {
  if (reason === "retirement") return "retired";
  if (reason === "death") return "deceased";
  return "terminated";
}

// ---------------------------------------------------------------------------
// Clearance
// ---------------------------------------------------------------------------

/** Matches the `area` check constraint on `clearance_items`, in working order. */
export const CLEARANCE_AREAS = [
  { value: "assets", label: "Assets" },
  { value: "it_access", label: "IT access" },
  { value: "finance", label: "Finance" },
  { value: "payroll", label: "Payroll" },
  { value: "hr", label: "HR" },
  { value: "line_manager", label: "Line manager" },
  { value: "facilities", label: "Facilities" },
  { value: "security", label: "Security" },
  { value: "library", label: "Library" },
  { value: "other", label: "Other" },
] as const;

export function areaLabel(area: string): string {
  return (
    CLEARANCE_AREAS.find((option) => option.value === area)?.label ??
    capitalise(humanise(area))
  );
}

const ITEM_STATUS_STYLES: Record<string, ToneStyle> = {
  outstanding: { label: "Outstanding", tone: "critical" },
  in_progress: { label: "In progress", tone: "warn" },
  cleared: { label: "Cleared", tone: "good" },
  waived: { label: "Waived", tone: "neutral" },
  not_applicable: { label: "Not applicable", tone: "neutral" },
};

export function itemStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(ITEM_STATUS_STYLES, status);
}

/** The statuses that still count as open for the database's refusal tests. */
export const OPEN_ITEM_STATUSES = ["outstanding", "in_progress"];

export function isOpenItem(status: string): boolean {
  return OPEN_ITEM_STATUSES.includes(status);
}

/**
 * Where an item came from. `generate_clearance_list` derives the asset, loan and
 * leave items from live records; everything else is entered by hand. Saying so
 * on the page is the difference between evidence and a tick-box.
 */
const SOURCE_LABELS: Record<string, { label: string; evidence: boolean; note: string }> = {
  asset: {
    label: "From the asset register",
    evidence: true,
    note: "An asset still recorded as issued to this employee.",
  },
  loan: {
    label: "From a live loan",
    evidence: true,
    note: "An active loan with a balance still outstanding.",
  },
  leave: {
    label: "From the leave balance",
    evidence: true,
    note: "The recorded leave balance at the time clearance was generated.",
  },
  payroll: {
    label: "From payroll",
    evidence: true,
    note: "Derived from the payroll records.",
  },
  access: {
    label: "From access records",
    evidence: true,
    note: "Derived from the access records.",
  },
  manual: {
    label: "Entered by hand",
    evidence: false,
    note: "A standard item, or one somebody added to this case.",
  },
};

export function sourceStyle(source: string): {
  label: string;
  evidence: boolean;
  note: string;
} {
  return (
    SOURCE_LABELS[source] ?? {
      label: capitalise(humanise(source)),
      evidence: false,
      note: "",
    }
  );
}

/** The reason the database insists on before it will accept a waiver. */
export const WAIVER_REASON_MIN = 5;

// ---------------------------------------------------------------------------
// Final settlement
// ---------------------------------------------------------------------------

const SETTLEMENT_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  calculated: { label: "Calculated", tone: "warn" },
  approved: { label: "Approved", tone: "warn" },
  paid: { label: "Paid", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function settlementStatusStyle(
  status: string | null | undefined,
): BadgeStyle {
  return styleFor(SETTLEMENT_STATUS_STYLES, status);
}

/**
 * The payment components of a final settlement, in the order the worksheet and
 * the case page both present them. `gross_payable` is the sum of these — but it
 * is computed by a database trigger, never here.
 */
export const PAYMENT_COMPONENTS = [
  {
    field: "outstanding_salary",
    label: "Outstanding salary",
    help: "Salary earned up to the last working day but not yet paid.",
  },
  {
    field: "leave_payment",
    label: "Leave payment",
    help: "The value of the leave balance being paid out.",
  },
  {
    field: "notice_payment",
    label: "Notice payment",
    help: "Payment in lieu of notice, where notice is not being worked.",
  },
  {
    field: "severance_payment",
    label: "Severance payment",
    help: "Severance or redundancy pay, where it is due.",
  },
  {
    field: "other_payments",
    label: "Other payments",
    help: "Anything else owed to the employee. Say what it is in the note.",
    noteField: "other_payments_note",
  },
] as const;

/**
 * The recoveries. `total_deductions` is the sum of these, again derived by the
 * database.
 */
export const RECOVERY_COMPONENTS = [
  {
    field: "loan_recovery",
    label: "Loan recovery",
    help: "The outstanding balance on any live loan, recovered from the payment.",
  },
  {
    field: "advance_recovery",
    label: "Advance recovery",
    help: "Salary or travel advances not yet acquitted.",
  },
  {
    field: "asset_recovery",
    label: "Asset recovery",
    help: "The agreed cost of anything not returned. This needs a decision on record, not an estimate.",
  },
  {
    field: "other_deductions",
    label: "Other deductions",
    help: "Anything else recovered. Say what it is in the note.",
    noteField: "other_deductions_note",
  },
] as const;

export type SettlementComponentField =
  | (typeof PAYMENT_COMPONENTS)[number]["field"]
  | (typeof RECOVERY_COMPONENTS)[number]["field"];

// ---------------------------------------------------------------------------
// Exit interview
// ---------------------------------------------------------------------------

/**
 * Free text in the column, but offering a list makes the answers comparable
 * across leavers, which is the only way exit interviews ever tell you anything.
 */
export const EXIT_REASON_OPTIONS = [
  { value: "pay", label: "Pay and benefits" },
  { value: "career", label: "Career progression" },
  { value: "management", label: "Relationship with management" },
  { value: "workload", label: "Workload or hours" },
  { value: "culture", label: "Working environment" },
  { value: "relocation", label: "Relocation" },
  { value: "health", label: "Health or family" },
  { value: "retirement", label: "Retirement" },
  { value: "other", label: "Other" },
] as const;

export function exitReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "Not recorded";
  return (
    EXIT_REASON_OPTIONS.find((option) => option.value === reason)?.label ??
    capitalise(humanise(reason))
  );
}

/** Renders a nullable boolean without pretending null means "no". */
export function yesNoUnknown(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not recorded";
  return value ? "Yes" : "No";
}
