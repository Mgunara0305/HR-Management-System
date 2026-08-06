/**
 * Presentation helpers for grievances. Pure functions only — this module is
 * imported by client components as well as pages.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

/**
 * A status and the tone it should read in.
 *
 * This used to carry a shadcn `variant` plus a literal Tailwind class such as
 * `bg-emerald-600 text-white dark:bg-emerald-700`. Two problems with that.
 * Those colours are fixed palette values, so they ignored the theme entirely —
 * the navy reskin landed on the shell and slid straight off these badges. And
 * they were never checked for contrast or colour-vision deficiency, unlike the
 * reserved `--status-*` pairs.
 *
 * The tone is chosen here rather than by `toneOf` because the shared map keys
 * on the word alone, and these words are domain-specific: `open` means an
 * unworked grievance here and an unresolved objective in performance. The
 * label stays here too — "Escalated to appeal" is this domain's wording for
 * `escalated`, and the generic humaniser cannot know that.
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

/** Today as YYYY-MM-DD, for comparisons against `date` columns. */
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

export const GRIEVANCE_CATEGORY_OPTIONS = [
  { value: "management", label: "How I am managed" },
  { value: "colleague", label: "A colleague's behaviour" },
  { value: "harassment", label: "Harassment" },
  { value: "discrimination", label: "Discrimination" },
  { value: "bullying", label: "Bullying" },
  { value: "pay", label: "Pay" },
  { value: "conditions", label: "Terms and conditions" },
  { value: "safety", label: "Safety at work" },
  { value: "workload", label: "Workload" },
  { value: "other", label: "Something else" },
] as const;

export function categoryLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return (
    GRIEVANCE_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ??
    capitalise(humanise(value))
  );
}

/**
 * Stage is where the grievance has got to in the procedure, not a verdict on
 * it. Informal and formal are both perfectly normal places to be, so neither
 * gets a judgement colour; appeal is the one that carries a deadline and an
 * escalation, so it reads as warning.
 */
const STAGE_STYLES: Record<string, ToneStyle> = {
  informal: { label: "Informal", tone: "neutral" },
  formal: { label: "Formal", tone: "info" },
  appeal: { label: "Appeal", tone: "warn" },
  closed: { label: "Closed", tone: "neutral" },
};

export function stageStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STAGE_STYLES, value);
}

/**
 * Everything still live reads as warning, because a grievance sitting open is
 * work somebody owes an employee and the list exists to surface exactly that.
 *
 * `not_upheld` is deliberately not critical. The grievance was heard and the
 * finding went against it — that is the procedure working, not a failure, and
 * a red cross beside a person's complaint would read as a rebuke.
 */
const STATUS_STYLES: Record<string, ToneStyle> = {
  open: { label: "Open", tone: "warn" },
  acknowledged: { label: "Acknowledged", tone: "warn" },
  under_investigation: { label: "Under investigation", tone: "warn" },
  meeting_held: { label: "Meeting held", tone: "warn" },
  resolved: { label: "Resolved", tone: "good" },
  not_upheld: { label: "Not upheld", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  escalated: { label: "Escalated to appeal", tone: "warn" },
  closed: { label: "Closed", tone: "neutral" },
};

export function statusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STATUS_STYLES, value);
}

const ACTION_STATUS_STYLES: Record<string, ToneStyle> = {
  open: { label: "Open", tone: "warn" },
  in_progress: { label: "In progress", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function actionStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(ACTION_STATUS_STYLES, value);
}

/** Statuses that still count as live work on a grievance. */
export function isLiveStatus(status: string): boolean {
  return !["resolved", "not_upheld", "withdrawn", "closed"].includes(status);
}

export const OUTCOME_OPTIONS = [
  {
    value: "resolved",
    label: "Upheld — resolved",
    description: "The grievance is accepted and something changes as a result.",
  },
  {
    value: "not_upheld",
    label: "Not upheld",
    description:
      "The grievance is not accepted. The reason recorded here is what the employee is told.",
  },
  {
    value: "withdrawn",
    label: "Withdrawn",
    description: "The employee no longer wishes to pursue it.",
  },
] as const;

/** The minimum this UI asks for on any recorded reason. */
export const REASON_MIN = 10;
