/**
 * Shared succession presentation helpers.
 *
 * Readiness, criticality, and retention risk are all recorded judgements. The
 * styling here reflects what somebody wrote down; nothing on these pages is
 * computed from tenure, pay, performance, or any other proxy.
 */

import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

const READINESS_STYLES: Record<string, BadgeStyle> = {
  ready_now: {
    label: "Ready now",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  ready_1_2_years: {
    label: "Ready in 1–2 years",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  ready_3_5_years: {
    label: "Ready in 3–5 years",
    variant: "secondary",
  },
  developing: {
    label: "Developing",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  not_ready: { label: "Not ready", variant: "outline" },
};

export function readinessStyle(readiness: string): BadgeStyle {
  return READINESS_STYLES[readiness] ?? { label: titleise(readiness), variant: "outline" };
}

/** Soonest-ready first; anything unrecognised sorts to the end. */
const READINESS_ORDER = [
  "ready_now",
  "ready_1_2_years",
  "ready_3_5_years",
  "developing",
  "not_ready",
];

export function readinessRank(readiness: string): number {
  const index = READINESS_ORDER.indexOf(readiness);
  return index === -1 ? READINESS_ORDER.length : index;
}

export const READINESS_OPTIONS = [
  { value: "ready_now", label: "Ready now" },
  { value: "ready_1_2_years", label: "Ready in 1–2 years" },
  { value: "ready_3_5_years", label: "Ready in 3–5 years" },
  { value: "developing", label: "Developing" },
  { value: "not_ready", label: "Not ready" },
] as const;

/** Successors that count towards the minimum: withdrawn and declined do not. */
export function countsTowardsCover(status: string): boolean {
  return status === "active" || status === "appointed";
}

const CRITICALITY_STYLES: Record<string, BadgeStyle> = {
  critical: { label: "Critical", variant: "destructive" },
  high: {
    label: "High",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  medium: { label: "Medium", variant: "outline" },
};

export function criticalityStyle(criticality: string): BadgeStyle {
  return CRITICALITY_STYLES[criticality] ?? { label: titleise(criticality), variant: "outline" };
}

const RISK_STYLES: Record<string, BadgeStyle> = {
  high: { label: "High", variant: "destructive" },
  medium: {
    label: "Medium",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  low: { label: "Low", variant: "outline" },
  critical: { label: "Critical", variant: "destructive" },
};

export function riskStyle(risk: string): BadgeStyle {
  return RISK_STYLES[risk] ?? { label: titleise(risk), variant: "outline" };
}

const CANDIDATE_STATUS_STYLES: Record<string, BadgeStyle> = {
  active: { label: "Active", variant: "secondary" },
  appointed: {
    label: "Appointed",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  withdrawn: { label: "Withdrawn", variant: "outline" },
  declined: { label: "Declined", variant: "outline" },
};

export function candidateStatusStyle(status: string): BadgeStyle {
  return CANDIDATE_STATUS_STYLES[status] ?? { label: titleise(status), variant: "outline" };
}

export const CRITICALITY_OPTIONS = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
] as const;

export const VACANCY_RISK_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
] as const;

export const IMPACT_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
] as const;

export const MOBILITY_OPTIONS = [
  { value: "none", label: "Not willing to relocate" },
  { value: "same_city", label: "Within the same city" },
  { value: "national", label: "Anywhere in the country" },
  { value: "regional", label: "Within the region" },
  { value: "international", label: "International" },
] as const;

/**
 * The standing note shown on every succession surface. Succession and
 * retention records are restricted by RLS to succession permission holders,
 * and the subject of a record is not shown it.
 */
export const RESTRICTED_NOTE =
  "Succession plans and retention assessments are restricted to holders of the succession permissions. They are not shown to the employee concerned, and not to their line manager by hierarchy. Record only what you would be prepared to explain to the person if it were ever disclosed.";
