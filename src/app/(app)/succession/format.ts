/**
 * Shared succession presentation helpers.
 *
 * Readiness, criticality, and retention risk are all recorded judgements. The
 * styling here reflects what somebody wrote down; nothing on these pages is
 * computed from tenure, pay, performance, or any other proxy.
 */

import type { StatusTone } from "@/components/ui/status-badge";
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

/**
 * A label and the tone it reads in, as declared by a style map below.
 */
export interface ToneStyle {
  label: string;
  tone: StatusTone;
}

/**
 * A resolved style, ready to spread into `<StatusBadge {...style} />`.
 *
 * These maps used to carry a shadcn `variant` plus a literal Tailwind class
 * such as `bg-emerald-600 text-white dark:bg-emerald-700`. Those are fixed
 * palette values: they ignore the theme, and unlike the reserved `--status-*`
 * pairs they were never checked for contrast or colour vision deficiency.
 *
 * The raw `status` rides along so the badge can pick a more specific icon for
 * values like `draft` or `cancelled`, and so a call site cannot pair one
 * status with another's label.
 */
export interface BadgeStyle extends ToneStyle {
  status: string;
}

const READINESS_STYLES: Record<string, ToneStyle> = {
  ready_now: { label: "Ready now", tone: "good" },
  ready_1_2_years: { label: "Ready in 1–2 years", tone: "info" },
  ready_3_5_years: { label: "Ready in 3–5 years", tone: "info" },
  developing: { label: "Developing", tone: "neutral" },
  not_ready: { label: "Not ready", tone: "neutral" },
};

export function readinessStyle(readiness: string): BadgeStyle {
  return { status: readiness, ...(READINESS_STYLES[readiness] ?? { label: titleise(readiness), tone: "neutral" }) };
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

const CRITICALITY_STYLES: Record<string, ToneStyle> = {
  critical: { label: "Critical", tone: "critical" },
  high: { label: "High", tone: "warn" },
  medium: { label: "Medium", tone: "neutral" },
};

export function criticalityStyle(criticality: string): BadgeStyle {
  return { status: criticality, ...(CRITICALITY_STYLES[criticality] ?? { label: titleise(criticality), tone: "neutral" }) };
}

const RISK_STYLES: Record<string, ToneStyle> = {
  high: { label: "High", tone: "warn" },
  medium: { label: "Medium", tone: "info" },
  low: { label: "Low", tone: "neutral" },
  critical: { label: "Critical", tone: "critical" },
};

export function riskStyle(risk: string): BadgeStyle {
  return { status: risk, ...(RISK_STYLES[risk] ?? { label: titleise(risk), tone: "neutral" }) };
}

const CANDIDATE_STATUS_STYLES: Record<string, ToneStyle> = {
  active: { label: "Active", tone: "info" },
  appointed: { label: "Appointed", tone: "good" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  declined: { label: "Declined", tone: "neutral" },
};

export function candidateStatusStyle(status: string): BadgeStyle {
  return { status: status, ...(CANDIDATE_STATUS_STYLES[status] ?? { label: titleise(status), tone: "neutral" }) };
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
