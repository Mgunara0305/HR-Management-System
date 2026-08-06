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
  type ToneStyle,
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
export type { BadgeStyle, ToneStyle };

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
  styles: Record<string, ToneStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { status: "unknown", label: "—", tone: "neutral" };
  return {
    status: value,
    ...(styles[value] ?? { label: capitalise(humanise(value)), tone: "neutral" }),
  };
}

const REQUEST_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Awaiting decision", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  rejected: { label: "Rejected", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  fulfilled: { label: "Fulfilled", tone: "good" },
};

export function requestStatusStyle(status: string | null): BadgeStyle {
  return styleOf(REQUEST_STATUS_STYLES, status);
}

const VACANCY_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  open: { label: "Open", tone: "info" },
  on_hold: { label: "On hold", tone: "warn" },
  filled: { label: "Filled", tone: "good" },
  closed: { label: "Closed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function vacancyStatusStyle(status: string | null): BadgeStyle {
  return styleOf(VACANCY_STATUS_STYLES, status);
}

const APPLICATION_STATUS_STYLES: Record<string, ToneStyle> = {
  active: { label: "Active", tone: "info" },
  offered: { label: "Offered", tone: "good" },
  hired: { label: "Hired", tone: "good" },
  rejected: { label: "Not selected", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  on_hold: { label: "On hold", tone: "warn" },
};

export function applicationStatusStyle(status: string | null): BadgeStyle {
  return styleOf(APPLICATION_STATUS_STYLES, status);
}

const OFFER_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  pending_approval: { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  issued: { label: "Issued", tone: "info" },
  accepted: { label: "Accepted", tone: "good" },
  declined: { label: "Declined", tone: "warn" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
  superseded: { label: "Superseded", tone: "neutral" },
};

export function offerStatusStyle(status: string | null): BadgeStyle {
  return styleOf(OFFER_STATUS_STYLES, status);
}

const CHECK_STATUS_STYLES: Record<string, ToneStyle> = {
  pending: { label: "Pending", tone: "neutral" },
  in_progress: { label: "In progress", tone: "warn" },
  clear: { label: "Clear", tone: "good" },
  flagged: { label: "Flagged", tone: "warn" },
  failed: { label: "Failed", tone: "critical" },
  waived: { label: "Waived", tone: "neutral" },
};

export function checkStatusStyle(status: string | null): BadgeStyle {
  return styleOf(CHECK_STATUS_STYLES, status);
}

const INTERVIEW_STATUS_STYLES: Record<string, ToneStyle> = {
  scheduled: { label: "Scheduled", tone: "info" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  no_show: { label: "No show", tone: "warn" },
  rescheduled: { label: "Rescheduled", tone: "neutral" },
};

export function interviewStatusStyle(status: string | null): BadgeStyle {
  return styleOf(INTERVIEW_STATUS_STYLES, status);
}

const SCREENING_OUTCOME_STYLES: Record<string, ToneStyle> = {
  pending: { label: "Pending", tone: "neutral" },
  shortlisted: { label: "Shortlisted", tone: "good" },
  rejected: { label: "Rejected", tone: "neutral" },
  hold: { label: "On hold", tone: "warn" },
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
