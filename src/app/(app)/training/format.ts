/**
 * Shared training and skills presentation helpers.
 *
 * Proficiency is never rendered as "n out of 5": the scale a skill uses is
 * configuration, so a level is shown against whatever the scale's own top
 * point is, or on its own when no scale has been set.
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
    return null;
  }
}

/** Money in the currency the record itself carries — never a fixed symbol. */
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

/** A proficiency or score: whole numbers stay whole, halves keep one place. */
export function formatLevel(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const level = Number(value);
  if (!Number.isFinite(level)) return "—";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(level);
}

/** "3 of 5" when the skill has a scale, otherwise just the level. */
export function formatLevelOnScale(
  value: number | string | null | undefined,
  scaleTop: number | null | undefined,
): string {
  const level = formatLevel(value);
  if (level === "—") return level;
  if (scaleTop === null || scaleTop === undefined) return level;
  return `${level} of ${formatLevel(scaleTop)}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

/** "1 place" / "2 places" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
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

const ENROLMENT_STATUS_STYLES: Record<string, ToneStyle> = {
  nominated: { label: "Nominated", tone: "info" },
  confirmed: { label: "Confirmed", tone: "good" },
  waitlisted: { label: "Waitlisted", tone: "warn" },
  attended: { label: "Attended", tone: "good" },
  partially_attended: { label: "Partly attended", tone: "warn" },
  absent: { label: "Absent", tone: "warn" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export function enrolmentStatusStyle(status: string): BadgeStyle {
  return { status: status, ...(ENROLMENT_STATUS_STYLES[status] ?? { label: titleise(status), tone: "neutral" }) };
}

/** Statuses that occupy one of a session's places, matching the SQL guard. */
export const PLACE_TAKING_STATUSES = [
  "nominated",
  "confirmed",
  "attended",
  "partially_attended",
  "absent",
] as const;

export function takesPlace(status: string): boolean {
  return (PLACE_TAKING_STATUSES as readonly string[]).includes(status);
}

const SESSION_STATUS_STYLES: Record<string, ToneStyle> = {
  scheduled: { label: "Scheduled", tone: "info" },
  in_progress: { label: "In progress", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  postponed: { label: "Postponed", tone: "warn" },
};

export function sessionStatusStyle(status: string): BadgeStyle {
  return { status: status, ...(SESSION_STATUS_STYLES[status] ?? { label: titleise(status), tone: "neutral" }) };
}

const RESULT_STYLES: Record<string, ToneStyle> = {
  pass: { label: "Pass", tone: "good" },
  merit: { label: "Merit", tone: "good" },
  distinction: { label: "Distinction", tone: "good" },
  fail: { label: "Fail", tone: "critical" },
  incomplete: { label: "Incomplete", tone: "warn" },
};

export function resultStyle(result: string): BadgeStyle {
  return { status: result, ...(RESULT_STYLES[result] ?? { label: titleise(result), tone: "neutral" }) };
}

/**
 * Gap statuses from analyse_skill_gaps. `expired` is deliberately styled apart
 * from `missing`: a lapsed certificate is a compliance problem with a date
 * attached, not the same thing as never having held the skill at all.
 */
const GAP_STATUS_STYLES: Record<string, ToneStyle> = {
  met: { label: "Met", tone: "good" },
  below_required: { label: "Below required", tone: "warn" },
  missing: { label: "Missing", tone: "critical" },
  expired: { label: "Expired", tone: "critical" },
};

export function gapStatusStyle(status: string): BadgeStyle {
  return { status: status, ...(GAP_STATUS_STYLES[status] ?? { label: titleise(status), tone: "neutral" }) };
}

/**
 * Row emphasis for the gap table, so expired reads differently from missing.
 *
 * Static class strings rather than the tone helpers used elsewhere: Tailwind
 * cannot build a class name from a runtime value, and a row needs a class
 * rather than an inline style so the table's own hover and stripe rules still
 * win where they should.
 */
export function gapRowClass(status: string, isMandatory: boolean): string {
  if (status === "expired") {
    return "bg-destructive/10 border-l-2 border-l-destructive";
  }
  if (status === "missing" && isMandatory) {
    return "bg-[var(--status-warn-surface)] border-l-2 border-l-[var(--status-warn)]";
  }
  return "";
}

export const DELIVERY_MODE_OPTIONS = [
  { value: "classroom", label: "Classroom" },
  { value: "online", label: "Online" },
  { value: "blended", label: "Blended" },
  { value: "on_the_job", label: "On the job" },
  { value: "coaching", label: "Coaching" },
  { value: "conference", label: "Conference" },
] as const;

export const PLAN_SOURCE_OPTIONS = [
  { value: "gap_analysis", label: "Skill gap analysis" },
  { value: "performance_review", label: "Performance review" },
  { value: "improvement_plan", label: "Improvement plan" },
  { value: "succession", label: "Succession" },
  { value: "statutory", label: "Statutory requirement" },
  { value: "request", label: "Employee request" },
  { value: "other", label: "Other" },
] as const;

export const ASSESSMENT_METHOD_OPTIONS = [
  { value: "self", label: "Self-assessment" },
  { value: "manager", label: "Manager assessment" },
  { value: "test", label: "Test" },
  { value: "certification", label: "Certification" },
  { value: "observation", label: "Observation" },
  { value: "other", label: "Other" },
] as const;

export const RESULT_OPTIONS = [
  { value: "pass", label: "Pass" },
  { value: "merit", label: "Merit" },
  { value: "distinction", label: "Distinction" },
  { value: "fail", label: "Fail" },
  { value: "incomplete", label: "Incomplete" },
] as const;

const PLAN_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Submitted", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  rejected: { label: "Rejected", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function planStatusStyle(status: string): BadgeStyle {
  return { status: status, ...(PLAN_STATUS_STYLES[status] ?? { label: titleise(status), tone: "neutral" }) };
}

/** The window the hub treats as "expiring soon". */
export const CERTIFICATE_HORIZON_DAYS = 90;
