/**
 * Shared policy presentation helpers.
 *
 * Nothing here decides whether a version is in force or whether someone owes
 * an acknowledgement. `publish_policy_version` and
 * `outstanding_policy_acknowledgements` answer both questions in the database;
 * these helpers only render what those answers already say.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Today as YYYY-MM-DD, for date inputs and date-only comparisons. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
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

const VERSION_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  published: { label: "Published", tone: "good" },
  superseded: { label: "Superseded", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export function versionStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(VERSION_STATUS_STYLES, status);
}

/** Matches the `category` check constraint on `policies`. */
export const POLICY_CATEGORY_OPTIONS = [
  { value: "general", label: "General" },
  { value: "conduct", label: "Conduct" },
  { value: "hr", label: "HR" },
  { value: "safety", label: "Safety" },
  { value: "it", label: "IT" },
  { value: "finance", label: "Finance" },
  { value: "privacy", label: "Privacy" },
  { value: "compliance", label: "Compliance" },
  { value: "other", label: "Other" },
] as const;

/** Matches the `method` check constraint on `policy_acknowledgements`. */
export const ACKNOWLEDGEMENT_METHOD_LABELS: Record<string, string> = {
  in_app: "In the system",
  signed_document: "Signed document",
  training: "During training",
  other: "Other",
};

export function acknowledgementMethodLabel(method: string | null | undefined): string {
  if (!method) return "—";
  return ACKNOWLEDGEMENT_METHOD_LABELS[method] ?? capitalise(humanise(method));
}

/**
 * The share of an eligible population that has acknowledged a version,
 * rendered as a whole percentage. Returns null when the eligible population is
 * not visible to the caller, so the page can say so instead of inventing one.
 */
export function coveragePercent(
  acknowledged: number,
  eligible: number | null,
): number | null {
  if (eligible === null || eligible <= 0) return null;
  return Math.round((acknowledged / eligible) * 100);
}
