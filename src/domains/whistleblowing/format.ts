/**
 * Presentation helpers and shared shapes for whistleblowing. Pure module — it
 * is imported by client components as well as by pages, so nothing here may
 * reach the database.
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

export const REPORT_CATEGORY_OPTIONS = [
  { value: "fraud", label: "Fraud" },
  { value: "theft", label: "Theft" },
  { value: "corruption", label: "Corruption or bribery" },
  { value: "safety", label: "Danger to health or safety" },
  { value: "environmental", label: "Environmental damage" },
  { value: "harassment", label: "Harassment" },
  { value: "discrimination", label: "Discrimination" },
  { value: "data_protection", label: "Misuse of personal data" },
  { value: "malpractice", label: "Malpractice" },
  { value: "other", label: "Something else" },
] as const;

export function categoryLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    REPORT_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ??
    capitalise(humanise(value))
  );
}

export const REPORT_CHANNEL_OPTIONS = [
  { value: "in_app", label: "Through this system" },
  { value: "email", label: "Email" },
  { value: "hotline", label: "Hotline" },
  { value: "letter", label: "Letter" },
  { value: "in_person", label: "In person" },
  { value: "other", label: "Other" },
] as const;

export function channelLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    REPORT_CHANNEL_OPTIONS.find((option) => option.value === value)?.label ??
    capitalise(humanise(value))
  );
}

const STATUS_STYLES: Record<string, BadgeStyle> = {
  received: {
    label: "Received",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  triaged: { label: "Triaged", variant: "secondary" },
  under_investigation: {
    label: "Under investigation",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  substantiated: {
    label: "Substantiated",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  unsubstantiated: { label: "Unsubstantiated", variant: "secondary" },
  referred: {
    label: "Referred on",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  closed: { label: "Closed", variant: "secondary" },
};

export function reportStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STATUS_STYLES, value);
}

/** Statuses triage can move a newly received report into. */
export const TRIAGE_STATUS_OPTIONS = [
  {
    value: "triaged",
    label: "Accept for assessment",
    description: "The concern is within scope and will be looked at.",
  },
  {
    value: "under_investigation",
    label: "Open an investigation",
    description: "Serious enough to investigate straight away.",
  },
  {
    value: "referred",
    label: "Refer on",
    description: "Handled elsewhere — a regulator, the police, or another process.",
  },
  {
    value: "closed",
    label: "Close without investigation",
    description: "Out of scope. The reason is recorded and shown in the triage note.",
  },
] as const;

export const OUTCOME_STATUS_OPTIONS = [
  {
    value: "substantiated",
    label: "Substantiated",
    description: "The concern was borne out by the evidence.",
  },
  {
    value: "unsubstantiated",
    label: "Unsubstantiated",
    description: "The evidence did not bear the concern out.",
  },
  {
    value: "referred",
    label: "Referred on",
    description: "Passed to another body to deal with.",
  },
  {
    value: "closed",
    label: "Closed",
    description: "Concluded without a finding either way.",
  },
] as const;

/** The minimum this UI asks for on a written reason. */
export const REASON_MIN = 10;

/** The shape `open_anonymous_report` returns. Internal notes are never in it. */
export interface AnonymousReportView {
  reference: string;
  status: string;
  received_on: string;
  category: string;
  summary: string;
  outcome_summary: string | null;
  messages: {
    direction: "from_reporter" | "to_reporter";
    body: string;
    at: string;
  }[];
}

/** The one-time credentials `submit_anonymous_report` returns. */
export interface AnonymousSubmissionReceipt {
  reference: string;
  access_code: string;
}
