/**
 * Shared onboarding and probation presentation helpers.
 *
 * Dates follow the application-wide en-GB convention. Status colours track the
 * two lifecycles the module has: a task moves blocked → pending → completed (or
 * waived), and a probation moves active → confirmed, extended or failed.
 */

import {
  formatDate,
  formatDateTime,
  humanise,
} from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** "1 task" / "3 tasks" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Today as a date-only string, for comparing against `date` columns. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Whole days from today to a date-only value. Negative when the date has
 * passed. Null when there is no date.
 */
export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null;
  const target = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(target)) return null;
  const now = Date.parse(`${today()}T00:00:00Z`);
  return Math.round((target - now) / 86_400_000);
}

/** "in 4 days" / "3 days ago" / "today" */
export function relativeDays(value: string | null | undefined): string {
  const days = daysUntil(value);
  if (days === null) return "—";
  if (days === 0) return "today";
  if (days > 0) return `in ${plural(days, "day")}`;
  return `${plural(-days, "day")} ago`;
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

const TASK_STATUS_STYLES: Record<string, BadgeStyle> = {
  pending: { label: "Pending", variant: "outline" },
  blocked: {
    label: "Blocked",
    variant: "secondary",
    className:
      "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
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
  waived: { label: "Waived", variant: "secondary" },
  overdue: { label: "Overdue", variant: "destructive" },
};

export function taskStatusStyle(status: string): BadgeStyle {
  return (
    TASK_STATUS_STYLES[status] ?? {
      label: capitalise(humanise(status)),
      variant: "outline",
    }
  );
}

const PLAN_STATUS_STYLES: Record<string, BadgeStyle> = {
  not_started: { label: "Not started", variant: "outline" },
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
};

export function planStatusStyle(status: string): BadgeStyle {
  return (
    PLAN_STATUS_STYLES[status] ?? {
      label: capitalise(humanise(status)),
      variant: "outline",
    }
  );
}

const PROBATION_STATUS_STYLES: Record<string, BadgeStyle> = {
  active: {
    label: "Active",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  extended: {
    label: "Extended",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  confirmed: {
    label: "Confirmed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  failed: { label: "Failed", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function probationStatusStyle(status: string): BadgeStyle {
  return (
    PROBATION_STATUS_STYLES[status] ?? {
      label: capitalise(humanise(status)),
      variant: "outline",
    }
  );
}

const OBJECTIVE_STATUS_STYLES: Record<string, BadgeStyle> = {
  open: { label: "Not assessed", variant: "outline" },
  met: {
    label: "Met",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  partially_met: {
    label: "Partially met",
    variant: "secondary",
    className:
      "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  not_met: { label: "Not met", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
};

export function objectiveStatusStyle(status: string): BadgeStyle {
  return (
    OBJECTIVE_STATUS_STYLES[status] ?? {
      label: capitalise(humanise(status)),
      variant: "outline",
    }
  );
}

/** Task owner roles, exactly the set the check constraint allows. */
export const OWNER_ROLE_OPTIONS = [
  { value: "hr", label: "HR" },
  { value: "line_manager", label: "Line manager" },
  { value: "it", label: "IT" },
  { value: "facilities", label: "Facilities" },
  { value: "finance", label: "Finance" },
  { value: "employee", label: "The new starter" },
  { value: "other", label: "Other" },
] as const;

export function ownerRoleLabel(role: string): string {
  return (
    OWNER_ROLE_OPTIONS.find((option) => option.value === role)?.label ??
    capitalise(humanise(role))
  );
}

/** Assessment outcomes for a probation objective; `open` means not yet judged. */
export const OBJECTIVE_OUTCOME_OPTIONS = [
  { value: "met", label: "Met" },
  { value: "partially_met", label: "Partially met" },
  { value: "not_met", label: "Not met" },
  { value: "withdrawn", label: "Withdrawn" },
] as const;

/** A task counts as done for progress once it is completed or waived. */
export const SETTLED_TASK_STATUSES = new Set(["completed", "waived"]);

/** A task is overdue when its due date has passed and it is still outstanding. */
export function isTaskOverdue(task: {
  due_date: string | null;
  status: string;
}): boolean {
  if (SETTLED_TASK_STATUSES.has(task.status)) return false;
  if (!task.due_date) return false;
  return task.due_date < today();
}

/** Probation records within this many days of ending need attention. */
export const PROBATION_SOON_DAYS = 30;

/** Shared class for the plain selects used across the onboarding forms. */
export const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";
