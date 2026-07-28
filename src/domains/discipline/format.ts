/**
 * Shared disciplinary presentation helpers.
 *
 * Nothing here decides anything. Whether a hearing may be held, whether a
 * sanction may be imposed and whether a warning still counts are all settled
 * in SQL (`20260728000054_discipline.sql`); these helpers only label what the
 * database has already recorded. The option lists mirror the check constraints
 * so the UI cannot offer a value the column would reject.
 */

import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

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

/** Now as the value a `datetime-local` input expects. */
export function nowLocalIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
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
  return map[value] ?? { label: capitalise(humanise(value)), variant: "outline" };
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

const CASE_STATUS_STYLES: Record<string, BadgeStyle> = {
  open: { label: "Open", variant: "outline" },
  under_investigation: {
    label: "Under investigation",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  awaiting_hearing: {
    label: "Awaiting hearing",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  heard: {
    label: "Heard",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  decided: {
    label: "Decided",
    variant: "default",
    className: "bg-violet-600 text-white dark:bg-violet-700",
  },
  appealed: {
    label: "Under appeal",
    variant: "default",
    className: "bg-teal-600 text-white dark:bg-teal-700",
  },
  closed: { label: "Closed", variant: "secondary" },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
};

export function caseStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(CASE_STATUS_STYLES, status);
}

const SEVERITY_STYLES: Record<string, BadgeStyle> = {
  minor: { label: "Minor", variant: "outline" },
  serious: {
    label: "Serious",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  gross: { label: "Gross", variant: "destructive" },
};

export function severityStyle(severity: string | null | undefined): BadgeStyle {
  return styleFor(SEVERITY_STYLES, severity);
}

/** Matches the `category` check constraint on `disciplinary_cases`. */
export const CASE_CATEGORY_OPTIONS = [
  { value: "conduct", label: "Conduct" },
  { value: "performance", label: "Performance" },
  { value: "attendance", label: "Attendance" },
  { value: "safety", label: "Safety" },
  { value: "dishonesty", label: "Dishonesty" },
  { value: "harassment", label: "Harassment" },
  { value: "substance", label: "Substance" },
  { value: "other", label: "Other" },
] as const;

/** Matches the `severity` check constraint on `disciplinary_cases`. */
export const CASE_SEVERITY_OPTIONS = [
  { value: "minor", label: "Minor" },
  { value: "serious", label: "Serious" },
  { value: "gross", label: "Gross" },
] as const;

/** The stages a case can be moved to by hand once it is under way. */
export const CASE_STAGE_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "under_investigation", label: "Under investigation" },
  { value: "awaiting_hearing", label: "Awaiting hearing" },
  { value: "heard", label: "Heard" },
  { value: "decided", label: "Decided" },
  { value: "appealed", label: "Under appeal" },
  { value: "closed", label: "Closed" },
  { value: "withdrawn", label: "Withdrawn" },
] as const;

/**
 * A one-line description of where a case has actually got to, read from the
 * records rather than from the status label. The two can disagree — the
 * records are the case.
 */
export function caseStageLabel(counts: {
  allegations: number;
  allegationsNotified: number;
  investigationsOpen: number;
  investigationsComplete: number;
  hearingsScheduled: number;
  hearingsHeld: number;
  sanctions: number;
  appealsOpen: number;
}): string {
  const parts: string[] = [];
  parts.push(
    counts.allegations === 0
      ? "No allegations recorded"
      : `${counts.allegationsNotified} of ${plural(counts.allegations, "allegation")} put to the employee`,
  );
  if (counts.investigationsComplete > 0) {
    parts.push("investigation complete");
  } else if (counts.investigationsOpen > 0) {
    parts.push("investigation under way");
  }
  if (counts.hearingsHeld > 0) {
    parts.push(`${plural(counts.hearingsHeld, "hearing")} held`);
  } else if (counts.hearingsScheduled > 0) {
    parts.push(`${plural(counts.hearingsScheduled, "hearing")} scheduled`);
  }
  if (counts.sanctions > 0) {
    parts.push(`${plural(counts.sanctions, "sanction")} imposed`);
  }
  if (counts.appealsOpen > 0) {
    parts.push(`${plural(counts.appealsOpen, "appeal")} outstanding`);
  }
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------
// Allegations
// ---------------------------------------------------------------------------

const FINDING_STYLES: Record<string, BadgeStyle> = {
  upheld: { label: "Upheld", variant: "destructive" },
  partially_upheld: {
    label: "Partially upheld",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  not_upheld: {
    label: "Not upheld",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
};

export function findingStyle(finding: string | null | undefined): BadgeStyle {
  return styleFor(FINDING_STYLES, finding);
}

/** Matches the `finding` check constraint on `disciplinary_allegations`. */
export const FINDING_OPTIONS = [
  { value: "upheld", label: "Upheld" },
  { value: "partially_upheld", label: "Partially upheld" },
  { value: "not_upheld", label: "Not upheld" },
  { value: "withdrawn", label: "Withdrawn" },
] as const;

/** How an allegation was put to the employee. Free text in the column. */
export const NOTIFICATION_METHOD_OPTIONS = [
  { value: "letter", label: "Letter" },
  { value: "email", label: "Email" },
  { value: "in_person", label: "In person" },
  { value: "hand_delivered", label: "Hand delivered" },
  { value: "other", label: "Other" },
] as const;

// ---------------------------------------------------------------------------
// Investigation
// ---------------------------------------------------------------------------

/** Matches the `recommendation` check constraint. */
export const RECOMMENDATION_OPTIONS = [
  { value: "no_action", label: "No action" },
  { value: "informal_action", label: "Informal action" },
  { value: "formal_hearing", label: "Formal hearing" },
  { value: "further_investigation", label: "Further investigation" },
] as const;

/** Matches the `evidence_type` check constraint on `investigation_evidence`. */
export const EVIDENCE_TYPE_OPTIONS = [
  { value: "statement", label: "Statement" },
  { value: "document", label: "Document" },
  { value: "cctv", label: "CCTV" },
  { value: "system_log", label: "System log" },
  { value: "physical", label: "Physical" },
  { value: "photo", label: "Photo" },
  { value: "other", label: "Other" },
] as const;

// ---------------------------------------------------------------------------
// Hearings
// ---------------------------------------------------------------------------

const HEARING_STATUS_STYLES: Record<string, BadgeStyle> = {
  scheduled: {
    label: "Scheduled",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  held: {
    label: "Held",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  adjourned: {
    label: "Adjourned",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  cancelled: { label: "Cancelled", variant: "secondary" },
  postponed: { label: "Postponed", variant: "secondary" },
};

export function hearingStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(HEARING_STATUS_STYLES, status);
}

/** The written justification the database requires to proceed in absence. */
export const ABSENCE_JUSTIFICATION_MIN = 10;

// ---------------------------------------------------------------------------
// Sanctions and appeals
// ---------------------------------------------------------------------------

const SANCTION_STATUS_STYLES: Record<string, BadgeStyle> = {
  active: {
    label: "In force",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  expired: { label: "Expired", variant: "secondary" },
  revoked: { label: "Revoked", variant: "secondary" },
  superseded_on_appeal: { label: "Set aside on appeal", variant: "secondary" },
};

export function sanctionStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(SANCTION_STATUS_STYLES, status);
}

const APPEAL_STATUS_STYLES: Record<string, BadgeStyle> = {
  lodged: { label: "Lodged", variant: "outline" },
  scheduled: {
    label: "Scheduled",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  heard: {
    label: "Heard",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  upheld: {
    label: "Upheld",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  partially_upheld: {
    label: "Partially upheld",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  dismissed: { label: "Dismissed", variant: "secondary" },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
  out_of_time: { label: "Out of time", variant: "secondary" },
};

export function appealStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(APPEAL_STATUS_STYLES, status);
}

/** The outcomes `decide_disciplinary_appeal` accepts. */
export const APPEAL_OUTCOME_OPTIONS = [
  {
    value: "upheld",
    label: "Upheld",
    description:
      "The appeal succeeds. The sanction it was brought against is set aside — the record stays, marked as superseded on appeal.",
  },
  {
    value: "partially_upheld",
    label: "Partially upheld",
    description:
      "Part of the appeal succeeds. The sanction stands unless it is separately revoked.",
  },
  {
    value: "dismissed",
    label: "Dismissed",
    description: "The appeal does not succeed and the sanction stands.",
  },
] as const;

/** The reasoning `decide_disciplinary_appeal` requires. */
export const APPEAL_REASON_MIN = 10;

/**
 * How long a live sanction has left, in the database's own terms. Null
 * `days_remaining` means the sanction has no expiry date at all.
 */
export function remainingLabel(days: number | null): string {
  if (days === null) return "No expiry";
  if (days <= 0) return "Expires today";
  return `${plural(days, "day")} remaining`;
}
