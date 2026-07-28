/**
 * Shared training and skills presentation helpers.
 *
 * Proficiency is never rendered as "n out of 5": the scale a skill uses is
 * configuration, so a level is shown against whatever the scale's own top
 * point is, or on its own when no scale has been set.
 */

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

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

const ENROLMENT_STATUS_STYLES: Record<string, BadgeStyle> = {
  nominated: {
    label: "Nominated",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  confirmed: {
    label: "Confirmed",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  waitlisted: { label: "Waitlisted", variant: "outline" },
  attended: {
    label: "Attended",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  partially_attended: {
    label: "Partly attended",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  absent: { label: "Absent", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "outline" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
};

export function enrolmentStatusStyle(status: string): BadgeStyle {
  return ENROLMENT_STATUS_STYLES[status] ?? { label: titleise(status), variant: "outline" };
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

const SESSION_STATUS_STYLES: Record<string, BadgeStyle> = {
  scheduled: { label: "Scheduled", variant: "secondary" },
  in_progress: {
    label: "In progress",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  completed: {
    label: "Completed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  cancelled: { label: "Cancelled", variant: "destructive" },
  postponed: { label: "Postponed", variant: "outline" },
};

export function sessionStatusStyle(status: string): BadgeStyle {
  return SESSION_STATUS_STYLES[status] ?? { label: titleise(status), variant: "outline" };
}

const RESULT_STYLES: Record<string, BadgeStyle> = {
  pass: {
    label: "Pass",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  merit: {
    label: "Merit",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  distinction: {
    label: "Distinction",
    variant: "default",
    className: "bg-emerald-700 text-white dark:bg-emerald-800",
  },
  fail: { label: "Fail", variant: "destructive" },
  incomplete: { label: "Incomplete", variant: "outline" },
};

export function resultStyle(result: string): BadgeStyle {
  return RESULT_STYLES[result] ?? { label: titleise(result), variant: "outline" };
}

/**
 * Gap statuses from analyse_skill_gaps. `expired` is deliberately styled apart
 * from `missing`: a lapsed certificate is a compliance problem with a date
 * attached, not the same thing as never having held the skill at all.
 */
const GAP_STATUS_STYLES: Record<string, BadgeStyle> = {
  met: {
    label: "Met",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  below_required: {
    label: "Below required",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  missing: {
    label: "Missing",
    variant: "outline",
    className: "border-dashed border-muted-foreground/60 text-muted-foreground",
  },
  expired: {
    label: "Expired",
    variant: "default",
    className: "bg-destructive text-white dark:bg-destructive/80",
  },
};

export function gapStatusStyle(status: string): BadgeStyle {
  return GAP_STATUS_STYLES[status] ?? { label: titleise(status), variant: "outline" };
}

/** Row emphasis for the gap table, so expired reads differently from missing. */
export function gapRowClass(status: string, isMandatory: boolean): string {
  if (status === "expired") {
    return "bg-destructive/10 border-l-2 border-l-destructive";
  }
  if (status === "missing" && isMandatory) {
    return "bg-amber-50/60 dark:bg-amber-950/30";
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

const PLAN_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  submitted: {
    label: "Submitted",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  approved: {
    label: "Approved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  rejected: { label: "Rejected", variant: "destructive" },
  completed: {
    label: "Completed",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function planStatusStyle(status: string): BadgeStyle {
  return PLAN_STATUS_STYLES[status] ?? { label: titleise(status), variant: "outline" };
}

/** The window the hub treats as "expiring soon". */
export const CERTIFICATE_HORIZON_DAYS = 90;
