/**
 * Presentation helpers for grievances. Pure functions only — this module is
 * imported by client components as well as pages.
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

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Today as YYYY-MM-DD, for comparisons against `date` columns. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function styleFor(
  map: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return map[value] ?? { label: capitalise(humanise(value)), variant: "outline" };
}

export const GRIEVANCE_CATEGORY_OPTIONS = [
  { value: "management", label: "How I am managed" },
  { value: "colleague", label: "A colleague's behaviour" },
  { value: "harassment", label: "Harassment" },
  { value: "discrimination", label: "Discrimination" },
  { value: "bullying", label: "Bullying" },
  { value: "pay", label: "Pay" },
  { value: "conditions", label: "Terms and conditions" },
  { value: "safety", label: "Safety at work" },
  { value: "workload", label: "Workload" },
  { value: "other", label: "Something else" },
] as const;

export function categoryLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    GRIEVANCE_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ??
    capitalise(humanise(value))
  );
}

const STAGE_STYLES: Record<string, BadgeStyle> = {
  informal: { label: "Informal", variant: "outline" },
  formal: {
    label: "Formal",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  appeal: {
    label: "Appeal",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  closed: { label: "Closed", variant: "secondary" },
};

export function stageStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STAGE_STYLES, value);
}

const STATUS_STYLES: Record<string, BadgeStyle> = {
  open: {
    label: "Open",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  acknowledged: { label: "Acknowledged", variant: "secondary" },
  under_investigation: {
    label: "Under investigation",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  meeting_held: {
    label: "Meeting held",
    variant: "default",
    className: "bg-violet-600 text-white dark:bg-violet-700",
  },
  resolved: {
    label: "Resolved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  not_upheld: { label: "Not upheld", variant: "secondary" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
  escalated: {
    label: "Escalated to appeal",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  closed: { label: "Closed", variant: "secondary" },
};

export function statusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STATUS_STYLES, value);
}

const ACTION_STATUS_STYLES: Record<string, BadgeStyle> = {
  open: { label: "Open", variant: "outline" },
  in_progress: { label: "In progress", variant: "secondary" },
  completed: {
    label: "Completed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  cancelled: { label: "Cancelled", variant: "secondary" },
};

export function actionStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(ACTION_STATUS_STYLES, value);
}

/** Statuses that still count as live work on a grievance. */
export function isLiveStatus(status: string): boolean {
  return !["resolved", "not_upheld", "withdrawn", "closed"].includes(status);
}

export const OUTCOME_OPTIONS = [
  {
    value: "resolved",
    label: "Upheld — resolved",
    description: "The grievance is accepted and something changes as a result.",
  },
  {
    value: "not_upheld",
    label: "Not upheld",
    description:
      "The grievance is not accepted. The reason recorded here is what the employee is told.",
  },
  {
    value: "withdrawn",
    label: "Withdrawn",
    description: "The employee no longer wishes to pursue it.",
  },
] as const;

/** The minimum this UI asks for on any recorded reason. */
export const REASON_MIN = 10;
