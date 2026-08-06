/**
 * Shared performance presentation helpers.
 *
 * Nothing here calculates a score. Scores, weight shares and contributions are
 * produced by the database (PRF-002) and arrive already rounded; these helpers
 * only render them. The rating scale is data too — no 1..5 appears anywhere in
 * this module.
 */

import type { StatusTone } from "@/components/ui/status-badge";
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
// Cycles
// ---------------------------------------------------------------------------

const CYCLE_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  goal_setting: { label: "Goal setting", tone: "info" },
  self_assessment: { label: "Self-assessment", tone: "info" },
  manager_review: { label: "Manager review", tone: "info" },
  calibration: { label: "Calibration", tone: "info" },
  finalised: { label: "Finalised", tone: "good" },
  closed: { label: "Closed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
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

const REVIEW_STATUS_STYLES: Record<string, ToneStyle> = {
  not_started: { label: "Not started", tone: "neutral" },
  self_assessment: { label: "Self-assessment", tone: "warn" },
  manager_review: { label: "Manager review", tone: "warn" },
  awaiting_calibration: { label: "Awaiting calibration", tone: "warn" },
  calibrated: { label: "Calibrated", tone: "info" },
  shared: { label: "Shared", tone: "info" },
  acknowledged: { label: "Acknowledged", tone: "info" },
  finalised: { label: "Finalised", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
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

const GOAL_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  agreed: { label: "Agreed", tone: "info" },
  in_progress: { label: "In progress", tone: "warn" },
  achieved: { label: "Achieved", tone: "good" },
  partially_achieved: { label: "Partially achieved", tone: "warn" },
  not_achieved: { label: "Not achieved", tone: "critical" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  carried_forward: { label: "Carried forward", tone: "neutral" },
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

const CALIBRATION_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  in_progress: { label: "In progress", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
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

const PLAN_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  active: { label: "Active", tone: "warn" },
  extended: { label: "Extended", tone: "warn" },
  completed_successful: { label: "Completed — successful", tone: "good" },
  completed_unsuccessful: { label: "Completed — unsuccessful", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function planStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(PLAN_STATUS_STYLES, status);
}

const OBJECTIVE_STATUS_STYLES: Record<string, ToneStyle> = {
  open: { label: "Not yet assessed", tone: "neutral" },
  met: { label: "Met", tone: "good" },
  partially_met: { label: "Partially met", tone: "warn" },
  not_met: { label: "Not met", tone: "critical" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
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
