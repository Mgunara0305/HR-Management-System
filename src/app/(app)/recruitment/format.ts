/**
 * Shared recruitment presentation helpers.
 *
 * Dates, money and quantities reuse the formatters the payroll pages already
 * use, so a salary range on a vacancy reads exactly like a salary anywhere
 * else in the product. Pure functions and constants only — safe to import
 * from both server and client components.
 */

import {
  capitalise,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  humanise,
  plural,
  type BadgeStyle,
} from "../payroll/format";

export {
  capitalise,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  humanise,
  plural,
};
export type { BadgeStyle };

/** Scores are percentages the database holds to two decimals. */
export function formatScore(
  value: number | string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "—";
  const score = Number(value);
  if (!Number.isFinite(score)) return "—";
  return `${formatQuantity(score, Number.isInteger(score) ? 0 : 2)}%`;
}

/** A candidate's display name. Nothing else about them is ever inlined. */
export function candidateName(
  candidate: { first_name: string; surname: string } | null | undefined,
): string {
  if (!candidate) return "Unknown candidate";
  return `${candidate.first_name} ${candidate.surname}`.trim();
}

/**
 * A vacancy's advertised pay, or null when the vacancy has not been marked
 * as showing its salary. Ranges are only rendered when `salary_visible`.
 */
export function salaryRangeLabel(vacancy: {
  salary_visible: boolean;
  min_salary: number | string | null;
  max_salary: number | string | null;
  salary_currency: string | null;
}): string | null {
  if (!vacancy.salary_visible) return null;
  const currency = vacancy.salary_currency ?? "";
  const min = vacancy.min_salary;
  const max = vacancy.max_salary;
  if (min === null && max === null) return null;
  if (min !== null && max !== null) {
    return `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`;
  }
  return formatMoney(min ?? max, currency);
}

// Status styling --------------------------------------------------------------

function styleOf(
  styles: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return (
    styles[value] ?? { label: capitalise(humanise(value)), variant: "outline" }
  );
}

const REQUEST_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  submitted: {
    label: "Awaiting decision",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  approved: {
    label: "Approved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  rejected: { label: "Rejected", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "outline" },
  fulfilled: { label: "Fulfilled", variant: "secondary" },
};

export function requestStatusStyle(status: string | null): BadgeStyle {
  return styleOf(REQUEST_STATUS_STYLES, status);
}

const VACANCY_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  open: {
    label: "Open",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  on_hold: {
    label: "On hold",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  filled: {
    label: "Filled",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  closed: { label: "Closed", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function vacancyStatusStyle(status: string | null): BadgeStyle {
  return styleOf(VACANCY_STATUS_STYLES, status);
}

const APPLICATION_STATUS_STYLES: Record<string, BadgeStyle> = {
  active: { label: "Active", variant: "secondary" },
  offered: {
    label: "Offered",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  hired: {
    label: "Hired",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  rejected: { label: "Not selected", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
  on_hold: { label: "On hold", variant: "outline" },
};

export function applicationStatusStyle(status: string | null): BadgeStyle {
  return styleOf(APPLICATION_STATUS_STYLES, status);
}

const OFFER_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  pending_approval: {
    label: "Awaiting approval",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  approved: {
    label: "Approved",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  issued: {
    label: "Issued",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  accepted: {
    label: "Accepted",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  declined: { label: "Declined", variant: "destructive" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
  expired: { label: "Expired", variant: "outline" },
  superseded: { label: "Superseded", variant: "outline" },
};

export function offerStatusStyle(status: string | null): BadgeStyle {
  return styleOf(OFFER_STATUS_STYLES, status);
}

const CHECK_STATUS_STYLES: Record<string, BadgeStyle> = {
  pending: { label: "Pending", variant: "outline" },
  in_progress: { label: "In progress", variant: "secondary" },
  clear: {
    label: "Clear",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  flagged: {
    label: "Flagged",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  failed: { label: "Failed", variant: "destructive" },
  waived: { label: "Waived", variant: "outline" },
};

export function checkStatusStyle(status: string | null): BadgeStyle {
  return styleOf(CHECK_STATUS_STYLES, status);
}

const INTERVIEW_STATUS_STYLES: Record<string, BadgeStyle> = {
  scheduled: { label: "Scheduled", variant: "secondary" },
  completed: {
    label: "Completed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  cancelled: { label: "Cancelled", variant: "outline" },
  no_show: { label: "No show", variant: "destructive" },
  rescheduled: { label: "Rescheduled", variant: "outline" },
};

export function interviewStatusStyle(status: string | null): BadgeStyle {
  return styleOf(INTERVIEW_STATUS_STYLES, status);
}

const SCREENING_OUTCOME_STYLES: Record<string, BadgeStyle> = {
  pending: { label: "Pending", variant: "outline" },
  shortlisted: {
    label: "Shortlisted",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  rejected: { label: "Rejected", variant: "destructive" },
  hold: { label: "On hold", variant: "secondary" },
};

export function screeningOutcomeStyle(outcome: string | null): BadgeStyle {
  return styleOf(SCREENING_OUTCOME_STYLES, outcome);
}

// Option lists mirroring the database check constraints -----------------------

export const EMPLOYMENT_TYPE_OPTIONS = [
  { value: "permanent", label: "Permanent" },
  { value: "fixed_term", label: "Fixed term" },
  { value: "contract", label: "Contract" },
  { value: "temporary", label: "Temporary" },
  { value: "intern", label: "Intern" },
  { value: "consultant", label: "Consultant" },
] as const;

export const REQUEST_TYPE_OPTIONS = [
  { value: "new", label: "New role" },
  { value: "replacement", label: "Replacement" },
  { value: "conversion", label: "Conversion" },
] as const;

export const CANDIDATE_SOURCE_OPTIONS = [
  { value: "direct", label: "Direct application" },
  { value: "referral", label: "Referral" },
  { value: "agency", label: "Agency" },
  { value: "job_board", label: "Job board" },
  { value: "internal", label: "Internal" },
  { value: "walk_in", label: "Walk-in" },
  { value: "other", label: "Other" },
] as const;

export const POSTING_CHANNEL_OPTIONS = [
  { value: "internal", label: "Internal only" },
  { value: "external", label: "External only" },
  { value: "both", label: "Internal and external" },
  { value: "agency", label: "Agency" },
  { value: "referral", label: "Referral" },
] as const;

export const INTERVIEW_TYPE_OPTIONS = [
  { value: "phone", label: "Phone" },
  { value: "video", label: "Video" },
  { value: "panel", label: "Panel" },
  { value: "technical", label: "Technical" },
  { value: "competency", label: "Competency" },
  { value: "final", label: "Final" },
  { value: "other", label: "Other" },
] as const;

export const CHECK_TYPE_OPTIONS = [
  { value: "reference", label: "Reference" },
  { value: "qualification", label: "Qualification" },
  { value: "criminal", label: "Criminal record" },
  { value: "credit", label: "Credit" },
  { value: "medical", label: "Medical" },
  { value: "identity", label: "Identity" },
  { value: "employment_history", label: "Employment history" },
  { value: "other", label: "Other" },
] as const;

export const CHECK_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In progress" },
  { value: "clear", label: "Clear" },
  { value: "flagged", label: "Flagged" },
  { value: "failed", label: "Failed" },
  { value: "waived", label: "Waived" },
] as const;

export const SCREENING_OUTCOME_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "rejected", label: "Rejected" },
  { value: "hold", label: "On hold" },
] as const;

export const RECOMMENDATION_OPTIONS = [
  { value: "strong_yes", label: "Strong yes" },
  { value: "yes", label: "Yes" },
  { value: "neutral", label: "Neutral" },
  { value: "no", label: "No" },
  { value: "strong_no", label: "Strong no" },
] as const;

export const INTERVIEW_OUTCOME_OPTIONS = [
  { value: "proceed", label: "Proceed" },
  { value: "hold", label: "Hold" },
  { value: "reject", label: "Reject" },
] as const;

const RECOMMENDATION_LABELS: Record<string, string> = Object.fromEntries(
  RECOMMENDATION_OPTIONS.map((option) => [option.value, option.label]),
);

export function recommendationLabel(value: string | null): string {
  if (!value) return "—";
  return RECOMMENDATION_LABELS[value] ?? capitalise(humanise(value));
}

/** The shared select styling used by every recruitment form. */
export const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";
