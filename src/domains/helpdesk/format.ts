/**
 * Presentation helpers for the HR helpdesk. Pure functions only — this module
 * is imported by client components as well as by pages.
 *
 * Nothing here computes a helpdesk statistic. Every figure on the queue comes
 * from `helpdesk_sla_performance`, which measures each ticket against the
 * target stamped when that ticket was opened and returns the caveats that go
 * with the answer. What this module does do is *describe* a due time the
 * database already computed — "4 hours left", "2 days over" — which is a
 * rendering of `resolve_due_at`, not a calculation of performance.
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

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

/** "1 ticket" / "2 tickets" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function styleFor(
  map: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return map[value] ?? { label: titleise(value), variant: "outline" };
}

// ---------------------------------------------------------------------------
// Status and priority
// ---------------------------------------------------------------------------

const STATUS_STYLES: Record<string, BadgeStyle> = {
  open: {
    label: "Open",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  acknowledged: { label: "Acknowledged", variant: "secondary" },
  in_progress: {
    label: "In progress",
    variant: "default",
    className: "bg-indigo-600 text-white dark:bg-indigo-700",
  },
  waiting_on_employee: {
    label: "Waiting on the employee",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  resolved: {
    label: "Resolved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  closed: { label: "Closed", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function ticketStatusStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(STATUS_STYLES, value);
}

const PRIORITY_STYLES: Record<string, BadgeStyle> = {
  low: { label: "Low", variant: "outline" },
  normal: { label: "Normal", variant: "outline" },
  high: {
    label: "High",
    variant: "secondary",
    className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  urgent: { label: "Urgent", variant: "destructive" },
};

export function priorityStyle(value: string | null | undefined): BadgeStyle {
  return styleFor(PRIORITY_STYLES, value);
}

export const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
] as const;

/** Statuses that still count as work in the queue. */
export const OPEN_TICKET_STATUSES = [
  "open",
  "acknowledged",
  "in_progress",
  "waiting_on_employee",
] as const;

export function isOpenStatus(status: string): boolean {
  return (OPEN_TICKET_STATUSES as readonly string[]).includes(status);
}

/**
 * Statuses a handler can move a live ticket to directly. Resolving and closing
 * are not here: the database refuses either without a resolution note, so they
 * have their own control that asks for one.
 */
export const WORKING_STATUS_OPTIONS = [
  {
    value: "acknowledged",
    label: "Acknowledged",
    description: "Seen, and the employee has been told it is being looked at.",
  },
  {
    value: "in_progress",
    label: "In progress",
    description: "Being worked on now.",
  },
  {
    value: "waiting_on_employee",
    label: "Waiting on the employee",
    description: "Nothing more can be done until they come back to us.",
  },
  {
    value: "cancelled",
    label: "Cancelled",
    description: "Raised in error or withdrawn. No resolution is recorded.",
  },
] as const;

// ---------------------------------------------------------------------------
// Service targets
// ---------------------------------------------------------------------------

const HOUR_MS = 3_600_000;

export interface TargetState {
  /** False when no SLA was in force when the ticket was opened. */
  hasTarget: boolean;
  breached: boolean;
  /** "4 hours left", "2 days over target", or an honest absence. */
  label: string;
}

function describeSpan(ms: number): string {
  const minutes = Math.max(Math.round(ms / 60_000), 0);
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.round(ms / HOUR_MS);
  if (hours < 48) return plural(hours, "hour");
  return plural(Math.round(ms / (24 * HOUR_MS)), "day");
}

/**
 * Describe a due time the database stamped on the ticket.
 *
 * `measuredAt` is the moment the obligation was met — `first_response_at` or
 * `resolved_at`. Passing null measures against now, which is what an open
 * ticket needs.
 */
export function timeAgainstTarget(
  dueAt: string | null | undefined,
  measuredAt: string | null | undefined,
  now: Date = new Date(),
): TargetState {
  if (!dueAt) {
    return {
      hasTarget: false,
      breached: false,
      label: "No service target was in force when this was opened",
    };
  }
  const due = new Date(dueAt).getTime();
  if (Number.isNaN(due)) {
    return { hasTarget: false, breached: false, label: "Target not readable" };
  }
  const at = measuredAt ? new Date(measuredAt).getTime() : now.getTime();
  const remaining = due - (Number.isNaN(at) ? now.getTime() : at);
  return {
    hasTarget: true,
    breached: remaining < 0,
    label:
      remaining < 0
        ? `${describeSpan(-remaining)} over target`
        : `${describeSpan(remaining)} left`,
  };
}

/** The reporting window the SLA panel asks the database for. */
export const SLA_WINDOW_DAYS = 90;

/** Values arrive from PostgREST as numeric and may legitimately be null. */
export function formatMeasure(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(amount);
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export type MessageDirection = "from_employee" | "to_employee" | "internal";

export interface DirectionStyle {
  label: string;
  /** Who can read a message of this kind. Shown on the thread. */
  audience: string;
  /** Container styling — internal notes must not look like a reply. */
  className: string;
  badge: BadgeStyle;
}

/**
 * An internal note and a reply to the employee are different in one way that
 * matters more than any other: the employee reads the reply and never sees the
 * note. The two are styled so that nobody has to remember which is which.
 */
export const DIRECTION_STYLES: Record<MessageDirection, DirectionStyle> = {
  from_employee: {
    label: "From the employee",
    audience: "Written by the employee.",
    className: "border-l-4 border-l-sky-500 bg-sky-50/60 dark:bg-sky-950/40",
    badge: {
      label: "From the employee",
      variant: "secondary",
      className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
    },
  },
  to_employee: {
    label: "Reply to the employee",
    audience: "The employee can read this.",
    className: "border-l-4 border-l-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40",
    badge: {
      label: "Sent to the employee",
      variant: "default",
      className: "bg-emerald-600 text-white dark:bg-emerald-700",
    },
  },
  internal: {
    label: "Internal note",
    audience: "Not visible to the employee.",
    className:
      "border-l-4 border-l-amber-500 border-dashed bg-amber-50/70 dark:bg-amber-950/40",
    badge: {
      label: "Internal — the employee cannot see this",
      variant: "secondary",
      className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
    },
  },
};

export function directionStyle(value: string | null | undefined): DirectionStyle {
  if (value === "to_employee" || value === "internal" || value === "from_employee") {
    return DIRECTION_STYLES[value];
  }
  return DIRECTION_STYLES.internal;
}

// ---------------------------------------------------------------------------
// Satisfaction
// ---------------------------------------------------------------------------

export const RATING_OPTIONS = [
  { value: 1, label: "1 — no help at all" },
  { value: 2, label: "2 — not much help" },
  { value: 3, label: "3 — adequate" },
  { value: 4, label: "4 — helpful" },
  { value: 5, label: "5 — completely sorted it" },
] as const;

/** The minimum this UI asks for on a resolution note; the database asks for 5. */
export const RESOLUTION_MIN = 10;

/** The minimum this UI asks for on any message body. */
export const MESSAGE_MIN = 2;

/** Statuses in which the database will accept a rating. */
export function isRateable(status: string): boolean {
  return status === "resolved" || status === "closed";
}
