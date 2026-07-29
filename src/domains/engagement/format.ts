/**
 * Presentation helpers for engagement. Pure functions only — this module is
 * imported by client components as well as by pages.
 *
 * Nothing here computes a survey statistic. Every count and every average on
 * screen comes from `survey_results`, which applies the survey's own minimum
 * before it returns anything, and returns the note explaining a withholding.
 * Recomputing any of that here would be a way round the suppression, so it is
 * not done — not even an "n responses so far" tally.
 *
 * The one number this module derives is a respondent's own length of service,
 * banded, and only because a survey that reports by tenure has to store a band
 * on the response. A band is deliberately coarse: it describes a group, not a
 * person.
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

/** "1 survey" / "2 surveys" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function styleFor(
  map: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return map[value] ?? { label: titleise(value), variant: "outline" };
}

// ---------------------------------------------------------------------------
// Surveys
// ---------------------------------------------------------------------------

const SURVEY_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  open: {
    label: "Open",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  closed: { label: "Closed", variant: "secondary" },
  archived: { label: "Archived", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function surveyStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(SURVEY_STATUS_STYLES, value);
}

export const SURVEY_TYPE_OPTIONS = [
  { value: "engagement", label: "Engagement" },
  { value: "pulse", label: "Pulse" },
  { value: "onboarding", label: "Onboarding" },
  { value: "exit", label: "Exit" },
  { value: "training", label: "Training" },
  { value: "custom", label: "Custom" },
] as const;

export const QUESTION_TYPE_OPTIONS = [
  { value: "scale", label: "Scale (a number between two labels)" },
  { value: "single_choice", label: "One choice from a list" },
  { value: "multiple_choice", label: "Any number of choices from a list" },
  { value: "yes_no", label: "Yes or no" },
  { value: "free_text", label: "Free text" },
] as const;

export function questionTypeLabel(value: string | null | undefined): string {
  const match = QUESTION_TYPE_OPTIONS.find((option) => option.value === value);
  return match ? match.label : titleise(value);
}

/** The lowest minimum the database will accept on a survey. */
export const MINIMUM_RESPONSES_FLOOR = 3;

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

export type GroupBy = "none" | "department" | "grade" | "branch" | "tenure";

export interface GroupOption {
  value: GroupBy;
  label: string;
}

/**
 * The splits this survey can actually be reported by.
 *
 * `survey_results` raises for any attribute the survey did not declare,
 * because that attribute was never captured on a response and pretending
 * otherwise would produce a misleading empty split. Only what the survey
 * declared is offered.
 */
export function groupOptionsFor(survey: {
  report_by_department: boolean;
  report_by_grade: boolean;
  report_by_branch: boolean;
  report_by_tenure: boolean;
}): GroupOption[] {
  const options: GroupOption[] = [{ value: "none", label: "All respondents" }];
  if (survey.report_by_department)
    options.push({ value: "department", label: "By department" });
  if (survey.report_by_grade) options.push({ value: "grade", label: "By grade" });
  if (survey.report_by_branch) options.push({ value: "branch", label: "By branch" });
  if (survey.report_by_tenure)
    options.push({ value: "tenure", label: "By length of service" });
  return options;
}

/** Narrow an arbitrary query string to a split this survey actually declared. */
export function resolveGroupBy(
  requested: string | undefined,
  options: GroupOption[],
): GroupBy {
  const match = options.find((option) => option.value === requested);
  return match ? match.value : "none";
}

export const DECLARED_ATTRIBUTE_LABELS: Array<{
  key: "report_by_department" | "report_by_grade" | "report_by_branch" | "report_by_tenure";
  label: string;
}> = [
  { key: "report_by_department", label: "Department" },
  { key: "report_by_grade", label: "Grade" },
  { key: "report_by_branch", label: "Branch" },
  { key: "report_by_tenure", label: "Length of service" },
];

// ---------------------------------------------------------------------------
// Length of service
// ---------------------------------------------------------------------------

/** The bands a response may carry. Coarse on purpose. */
export const TENURE_BANDS = [
  "Under 1 year",
  "1 to 3 years",
  "3 to 5 years",
  "5 to 10 years",
  "10 years or more",
] as const;

/**
 * Band a respondent's own length of service.
 *
 * This is the only figure derived outside the database in this domain, and it
 * describes one person's service, not a survey result. A survey that does not
 * declare `report_by_tenure` never receives it: the database strips it.
 */
export function tenureBand(
  startDate: string | null | undefined,
  today: Date = new Date(),
): string | null {
  if (!startDate) return null;
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) return null;
  const years =
    (today.getTime() - start.getTime()) / (365.2425 * 24 * 60 * 60 * 1000);
  if (years < 0) return null;
  if (years < 1) return TENURE_BANDS[0];
  if (years < 3) return TENURE_BANDS[1];
  if (years < 5) return TENURE_BANDS[2];
  if (years < 10) return TENURE_BANDS[3];
  return TENURE_BANDS[4];
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

/** One row of `survey_results`, exactly as the database returns it. */
export interface SurveyResultRow {
  group_label: string;
  question: string;
  question_type: string;
  response_count: number | null;
  average_score: number | string | null;
  is_suppressed: boolean;
  note: string | null;
}

/** Render a figure the database produced. Never used on a suppressed row. */
export function formatScore(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(amount);
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

const SUGGESTION_STATUS_STYLES: Record<string, BadgeStyle> = {
  received: {
    label: "Received",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  under_review: {
    label: "Being looked at",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  accepted: {
    label: "Accepted",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  implemented: {
    label: "Implemented",
    variant: "default",
    className: "bg-emerald-700 text-white dark:bg-emerald-800",
  },
  declined: { label: "Declined", variant: "outline" },
  duplicate: { label: "Already suggested", variant: "outline" },
};

export function suggestionStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(SUGGESTION_STATUS_STYLES, value);
}

/** Statuses a reviewer can set, with what each one commits to. */
export const SUGGESTION_DECISION_OPTIONS = [
  {
    value: "under_review",
    label: "Being looked at",
    description: "Received and with somebody, but not decided.",
  },
  {
    value: "accepted",
    label: "Accepted",
    description: "Going to be done. Say when, if you know.",
  },
  {
    value: "implemented",
    label: "Implemented",
    description: "Actually done, on the date recorded.",
  },
  {
    value: "declined",
    label: "Declined",
    description: "Not going to be done. The reason is the whole point.",
  },
  {
    value: "duplicate",
    label: "Already suggested",
    description: "The same idea is already being handled elsewhere.",
  },
] as const;

/** Statuses that still need somebody to look at them. */
export const SUGGESTION_OPEN_STATUSES = ["received", "under_review"] as const;

// ---------------------------------------------------------------------------
// Recognition
// ---------------------------------------------------------------------------

const RECOGNITION_STATUS_STYLES: Record<string, BadgeStyle> = {
  nominated: {
    label: "Nominated",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  approved: { label: "Approved", variant: "secondary" },
  awarded: {
    label: "Awarded",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  declined: { label: "Declined", variant: "outline" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
};

export function recognitionStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(RECOGNITION_STATUS_STYLES, value);
}

/** Money the database stored against an award, in the currency it stored. */
export function formatAward(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): string | null {
  if (amount === null || amount === undefined || amount === "") return null;
  const value = Number(amount);
  if (!Number.isFinite(value) || value === 0) return null;
  if (!currency) {
    return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
  }
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/** The minimum this UI asks for on anything somebody has to justify. */
export const REASON_MIN = 10;
export const DETAIL_MIN = 20;
