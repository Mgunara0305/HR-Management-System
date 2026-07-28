/**
 * Shared policy presentation helpers.
 *
 * Nothing here decides whether a version is in force or whether someone owes
 * an acknowledgement. `publish_policy_version` and
 * `outstanding_policy_acknowledgements` answer both questions in the database;
 * these helpers only render what those answers already say.
 */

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

const VERSION_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  published: {
    label: "Published",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  superseded: { label: "Superseded", variant: "secondary" },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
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
