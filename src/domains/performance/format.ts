/**
 * Shared performance presentation helpers.
 *
 * Nothing here calculates a score. Scores, weight shares and contributions are
 * produced by the database (PRF-002) and arrive already rounded; these helpers
 * only render them. The rating scale is data too — no 1..5 appears anywhere in
 * this module.
 */

import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

/**
 * Render a score exactly as the database produced it. Contributions and the
 * calculated score are numeric(8,4); showing four decimals is what makes the
 * contribution column visibly add up to the total.
 */
export function formatScore(
  value: number | string | null | undefined,
  fractionDigits = 4,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

/** Percentages (weight shares, normalised ratings, goal progress). */
export function formatPercent(
  value: number | string | null | undefined,
  fractionDigits = 2,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return `${new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount)}%`;
}

/** A raw rating rendered against the scale it was given on: "4 / 5". */
export function formatRating(
  value: number | string | null | undefined,
  scaleMax: number | string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const score = Number(value);
  if (!Number.isFinite(score)) return "—";
  const max = Number(scaleMax);
  const rendered = new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
  }).format(score);
  if (!Number.isFinite(max)) return rendered;
  return `${rendered} / ${new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
  }).format(max)}`;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

function styleFor(
  map: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return (
    map[value] ?? { label: capitalise(humanise(value)), variant: "outline" }
  );
}

// ---------------------------------------------------------------------------
// Cycles
// ---------------------------------------------------------------------------

const CYCLE_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  goal_setting: {
    label: "Goal setting",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  self_assessment: {
    label: "Self-assessment",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  manager_review: {
    label: "Manager review",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  calibration: {
    label: "Calibration",
    variant: "default",
    className: "bg-violet-600 text-white dark:bg-violet-700",
  },
  finalised: {
    label: "Finalised",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  closed: { label: "Closed", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function cycleStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(CYCLE_STATUS_STYLES, status);
}

export const CYCLE_TYPE_OPTIONS = [
  { value: "annual", label: "Annual" },
  { value: "mid_year", label: "Mid-year" },
  { value: "quarterly", label: "Quarterly" },
  { value: "probation", label: "Probation" },
  { value: "project", label: "Project" },
] as const;

/**
 * The stage a cycle moves to next. Self-assessment is skipped when the cycle
 * does not allow one, so the UI never offers a stage the cycle has switched
 * off. Returns null at the end of the sequence.
 */
export function nextCycleStatus(
  status: string,
  allowSelfAssessment: boolean,
): { value: string; label: string } | null {
  switch (status) {
    case "draft":
      return { value: "goal_setting", label: "Open for goal setting" };
    case "goal_setting":
      return allowSelfAssessment
        ? { value: "self_assessment", label: "Move to self-assessment" }
        : { value: "manager_review", label: "Move to manager review" };
    case "self_assessment":
      return { value: "manager_review", label: "Move to manager review" };
    case "manager_review":
      return { value: "calibration", label: "Move to calibration" };
    case "calibration":
      return { value: "finalised", label: "Mark cycle finalised" };
    case "finalised":
      return { value: "closed", label: "Close cycle" };
    default:
      return null;
  }
}

/** Statuses a cycle can still be cancelled from. */
export function cycleCanBeCancelled(status: string): boolean {
  return !["finalised", "closed", "cancelled"].includes(status);
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

const REVIEW_STATUS_STYLES: Record<string, BadgeStyle> = {
  not_started: { label: "Not started", variant: "outline" },
  self_assessment: {
    label: "Self-assessment",
    variant: "secondary",
  },
  manager_review: {
    label: "Manager review",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  awaiting_calibration: {
    label: "Awaiting calibration",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  calibrated: {
    label: "Calibrated",
    variant: "default",
    className: "bg-violet-600 text-white dark:bg-violet-700",
  },
  shared: {
    label: "Shared",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  acknowledged: {
    label: "Acknowledged",
    variant: "default",
    className: "bg-teal-600 text-white dark:bg-teal-700",
  },
  finalised: {
    label: "Finalised",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function reviewStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(REVIEW_STATUS_STYLES, status);
}

/** Display order for the review status roll-up on the hub and cycle pages. */
export const REVIEW_STATUS_ORDER = [
  "not_started",
  "self_assessment",
  "manager_review",
  "awaiting_calibration",
  "calibrated",
  "shared",
  "acknowledged",
  "finalised",
  "cancelled",
] as const;

/** A review is visible to its subject only from this point onwards (RLS). */
export function reviewIsSharedWithEmployee(status: string): boolean {
  return ["shared", "acknowledged", "finalised"].includes(status);
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

const GOAL_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  agreed: {
    label: "Agreed",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  in_progress: { label: "In progress", variant: "secondary" },
  achieved: {
    label: "Achieved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  partially_achieved: {
    label: "Partially achieved",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  not_achieved: { label: "Not achieved", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
  carried_forward: { label: "Carried forward", variant: "secondary" },
};

export function goalStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(GOAL_STATUS_STYLES, status);
}

export const GOAL_TYPE_OPTIONS = [
  { value: "objective", label: "Objective" },
  { value: "kra", label: "Key result area" },
  { value: "kpi", label: "KPI" },
  { value: "development", label: "Development" },
  { value: "project", label: "Project" },
] as const;

export const GOAL_STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "agreed", label: "Agreed" },
  { value: "in_progress", label: "In progress" },
  { value: "achieved", label: "Achieved" },
  { value: "partially_achieved", label: "Partially achieved" },
  { value: "not_achieved", label: "Not achieved" },
  { value: "withdrawn", label: "Withdrawn" },
  { value: "carried_forward", label: "Carried forward" },
] as const;

/**
 * Goals the finalisation rule expects to be rated. Kept in step with
 * finalise_performance_review, which ignores draft and withdrawn goals.
 */
export function goalCountsTowardsReview(status: string): boolean {
  return status !== "draft" && status !== "withdrawn";
}

export const EVIDENCE_TYPE_OPTIONS = [
  { value: "note", label: "Note" },
  { value: "document", label: "Document" },
  { value: "metric", label: "Metric" },
  { value: "feedback", label: "Feedback" },
  { value: "achievement", label: "Achievement" },
  { value: "incident", label: "Incident" },
] as const;

// ---------------------------------------------------------------------------
// Calibration
// ---------------------------------------------------------------------------

const CALIBRATION_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  in_progress: {
    label: "In progress",
    variant: "default",
    className: "bg-violet-600 text-white dark:bg-violet-700",
  },
  completed: {
    label: "Completed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function calibrationStatusStyle(
  status: string | null | undefined,
): BadgeStyle {
  return styleFor(CALIBRATION_STATUS_STYLES, status);
}

export const COMPARISON_BASIS_OPTIONS = [
  { value: "department", label: "Department" },
  { value: "grade", label: "Job grade" },
  { value: "position", label: "Position" },
  { value: "function", label: "Function" },
  { value: "company", label: "Company" },
  { value: "other", label: "Other" },
] as const;

export const CALIBRATION_ROLE_OPTIONS = [
  { value: "facilitator", label: "Facilitator" },
  { value: "panellist", label: "Panellist" },
  { value: "hr", label: "HR" },
  { value: "observer", label: "Observer" },
] as const;

/** The minimum the database enforces on a calibration reason. */
export const CALIBRATION_REASON_MIN = 10;

// ---------------------------------------------------------------------------
// Improvement plans
// ---------------------------------------------------------------------------

const PLAN_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  active: {
    label: "Active",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  extended: {
    label: "Extended",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  completed_successful: {
    label: "Completed — successful",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  completed_unsuccessful: {
    label: "Completed — unsuccessful",
    variant: "destructive",
  },
  cancelled: { label: "Cancelled", variant: "secondary" },
};

export function planStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(PLAN_STATUS_STYLES, status);
}

const OBJECTIVE_STATUS_STYLES: Record<string, BadgeStyle> = {
  open: { label: "Not yet assessed", variant: "outline" },
  met: {
    label: "Met",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  partially_met: {
    label: "Partially met",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  not_met: { label: "Not met", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
};

export function objectiveStatusStyle(
  status: string | null | undefined,
): BadgeStyle {
  return styleFor(OBJECTIVE_STATUS_STYLES, status);
}

export const OBJECTIVE_ASSESSMENT_OPTIONS = [
  { value: "met", label: "Met" },
  { value: "partially_met", label: "Partially met" },
  { value: "not_met", label: "Not met" },
  { value: "withdrawn", label: "Withdrawn" },
] as const;

export const PLAN_CLOSE_ACTIONS = [
  {
    value: "successful",
    label: "Close as successful",
    description:
      "The concerns have been addressed. Requires every objective assessed and at least one recorded check-in.",
  },
  {
    value: "unsuccessful",
    label: "Close as unsuccessful",
    description:
      "The concerns remain. Requires every objective assessed and at least one recorded check-in.",
  },
  {
    value: "extend",
    label: "Extend the plan",
    description: "Give more time. Needs a later end date than the current one.",
  },
  {
    value: "cancel",
    label: "Cancel the plan",
    description: "The plan should no longer stand.",
  },
] as const;

/** The minimum the database enforces on a plan outcome note. */
export const PLAN_OUTCOME_MIN = 10;

/** Today as YYYY-MM-DD, for date-only comparisons against `date` columns. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
