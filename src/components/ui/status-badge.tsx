import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Clock,
  FileEdit,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * A status, shown the same way everywhere.
 *
 * Status was previously a plain `<Badge variant="outline">` in most of the
 * application — 450 of them, all the same grey pill. "Approved", "rejected"
 * and "draft" looked identical, so the reader had to actually read every row
 * to find the one that needed attention.
 *
 * Three rules hold here.
 *
 * **Colour is never the only channel.** Every badge carries an icon and the
 * word itself. That is what makes it survive colour vision deficiency,
 * greyscale printing and forced-colors mode.
 *
 * **Status hues are reserved.** They are their own tokens, distinct from the
 * chart palette. A colour that means "critical" cannot also mean "series 4".
 *
 * **The mapping lives here, not in each page.** `overdue` is a warning
 * everywhere or nowhere.
 */

export type StatusTone = "good" | "warn" | "critical" | "info" | "neutral";

const TONE: Record<StatusTone, { surface: string; ink: string }> = {
  good: { surface: "var(--status-good-surface)", ink: "var(--status-good)" },
  warn: { surface: "var(--status-warn-surface)", ink: "var(--status-warn)" },
  critical: {
    surface: "var(--status-critical-surface)",
    ink: "var(--status-critical)",
  },
  info: { surface: "var(--status-info-surface)", ink: "var(--status-info)" },
  neutral: {
    surface: "var(--status-neutral-surface)",
    ink: "var(--status-neutral)",
  },
};

const ICON: Record<StatusTone, LucideIcon> = {
  good: CheckCircle2,
  warn: Clock,
  critical: XCircle,
  info: CircleDot,
  neutral: CircleDashed,
};

/**
 * The statuses this schema actually uses, taken from the check constraints
 * rather than invented. Anything unlisted falls back to neutral, which is the
 * safe direction: an unknown status should look unremarkable, not alarming.
 */
const STATUS_TONE: Record<string, StatusTone> = {
  // Settled well
  active: "good",
  approved: "good",
  completed: "good",
  succeeded: "good",
  closed: "good",
  paid: "good",
  resolved: "good",
  returned: "good",
  // In flight
  pending: "warn",
  submitted: "warn",
  in_progress: "warn",
  running: "warn",
  in_review: "warn",
  awaiting_approval: "warn",
  on_hold: "warn",
  overdue: "warn",
  expiring: "warn",
  // Settled badly
  rejected: "critical",
  failed: "critical",
  expired: "critical",
  terminated: "critical",
  suspended: "critical",
  breached: "critical",
  // Not started or set aside
  draft: "neutral",
  cancelled: "neutral",
  archived: "neutral",
  inactive: "neutral",
  withdrawn: "neutral",
  // Notable but not a judgement
  on_leave: "info",
  scheduled: "info",
  queued: "info",

  // ---------------------------------------------------------------------
  // Gathered from the per-page maps this component replaces. Without these
  // they would fall back to neutral, which is safe but throws away meaning
  // the old maps carried.
  // ---------------------------------------------------------------------
  present: "good",
  explained: "good",
  published: "good",
  renewed: "good",

  // The old attendance map had `late` as destructive — the same red as an
  // unauthorised absence. Arriving late is not a failure of the same kind, and
  // making the two look identical wastes the strongest colour in the palette.
  late: "warn",
  detected: "warn",
  exception: "warn",
  awaiting_explanation: "warn",
  missing_clock_in: "warn",
  missing_clock_out: "warn",
  hr_review: "warn",
  manager_review: "warn",

  absent: "critical",
  unauthorised_absence: "critical",

  // Judgement calls, stated rather than buried.
  //
  // `deceased` is neutral. It is not a failure, and a red badge with a cross
  // against a person who has died would be indefensible.
  //
  // `probation` and `notice` are states, not verdicts on the person. Amber
  // with a clock reads as "something is overdue"; these are simply where
  // somebody is in their employment, so they are informational.
  //
  // `retired` is a completed career, not an inactive record.
  deceased: "neutral",
  retired: "neutral",
  probation: "info",
  notice: "info",
  applied: "info",
};

/** A few statuses read better with a more specific icon than their tone's. */
const STATUS_ICON: Record<string, LucideIcon> = {
  draft: FileEdit,
  cancelled: Ban,
  withdrawn: Ban,
  overdue: AlertTriangle,
  breached: AlertTriangle,
  // Critical, but not a rejection. A substantiated whistleblowing report is a
  // finding that something was wrong and needs acting on; the tone's default
  // cross would read as "dismissed", which is the opposite.
  //
  // `upheld` deliberately has no entry here. It flips meaning between domains
  // and even within one: a disciplinary finding upheld is critical, an appeal
  // upheld is a good outcome for the same person. A single icon keyed on the
  // word would be wrong half the time, so it is left to the tone.
  substantiated: AlertTriangle,
};

export function toneOf(status: string): StatusTone {
  return STATUS_TONE[status.toLowerCase().replaceAll(" ", "_")] ?? "neutral";
}

/** `in_progress` → `In progress`. Sentence case, not Title Case. */
export function humaniseStatus(status: string): string {
  const words = status.replaceAll("_", " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function StatusBadge({
  status,
  label,
  tone: toneOverride,
  variant = "soft",
  className,
}: {
  /** The raw value, e.g. `in_progress`. */
  status: string;
  /** Override the displayed text; the status still decides the tone. */
  label?: string;
  /** Override the tone where a domain disagrees with the default mapping. */
  tone?: StatusTone;
  /**
   * `soft` is a pale surface with coloured ink — the default, and the right
   * choice in a dense table where a column of solid pills would shout.
   *
   * `filled` is the solid pill from the v2 reference. Use it where a status is
   * the point of the row rather than one column among nine: an approvals
   * queue, a recent-applications list.
   *
   * White on the status colour, which is why the ink steps are dark enough to
   * carry it — that was checked, not assumed.
   */
  variant?: "soft" | "filled";
  className?: string;
}) {
  const key = status.toLowerCase().replaceAll(" ", "_");
  const tone = toneOverride ?? toneOf(status);
  const Icon = STATUS_ICON[key] ?? ICON[tone];
  const { surface, ink } = TONE[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      // `filled` pairs the ink with the surface rather than with white.
      //
      // White was wrong. In light mode the ink is dark and white on it reads
      // at about 5:1, which is where that choice came from — but the dark
      // theme inverts the pair, the ink becomes a *light* colour, and white on
      // it measured 2.03–2.84:1 across all five tones. Failing, on every
      // filled badge in the product, in one of two themes.
      //
      // The surface token is already the ink's opposite in both themes, so
      // using it as the foreground is correct by construction rather than by
      // a value that happened to work in the theme it was checked in.
      style={
        variant === "filled"
          ? { background: ink, color: surface }
          : { background: surface, color: ink }
      }
    >
      {/* Decorative: the word beside it already carries the meaning. */}
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label ?? humaniseStatus(status)}
    </span>
  );
}
