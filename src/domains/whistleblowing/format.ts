/**
 * Presentation helpers and shared shapes for whistleblowing. Pure module — it
 * is imported by client components as well as by pages, so nothing here may
 * reach the database.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

/**
 * A status and the tone it reads in. See the note on the same interface in
 * `@/domains/grievances/format` — the fixed palette classes this replaced
 * ignored the theme and had never been contrast-checked.
 */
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
  map: Record<string, ToneStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { status: "unknown", label: "—", tone: "neutral" };
  const found = map[value];
  return found
    ? { status: value, ...found }
    : { status: value, label: capitalise(humanise(value)), tone: "neutral" };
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

/**
 * `substantiated` was green here, which is the wrong way round. Green with a
 * tick says "this went well"; a substantiated report means the wrongdoing was
 * real and confirmed, and it is the gravest state on this list for whoever has
 * to act on it. It reads critical, with a warning triangle rather than the
 * tone's default cross — a cross would say the report was rejected.
 *
 * `unsubstantiated` stays neutral rather than going green or red. The
 * allegation was not proven; that is neither a success nor a finding against
 * the person who raised it, and this register is read by people who must not
 * be discouraged from raising the next one.
 */
const STATUS_STYLES: Record<string, ToneStyle> = {
  received: { label: "Received", tone: "warn" },
  triaged: { label: "Triaged", tone: "warn" },
  under_investigation: { label: "Under investigation", tone: "warn" },
  substantiated: { label: "Substantiated", tone: "critical" },
  unsubstantiated: { label: "Unsubstantiated", tone: "neutral" },
  referred: { label: "Referred on", tone: "info" },
  closed: { label: "Closed", tone: "neutral" },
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
