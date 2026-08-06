import {
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { StatusTone } from "@/components/ui/status-badge";

/**
 * A short standing note on a page: what is outstanding, what has been done,
 * what somebody should know before they act.
 *
 * These were forty-seven hand-rolled banners before this existed, almost all
 * of them some spelling of
 * `border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 …`.
 * Two problems with that. The colours are fixed palette values, so they
 * ignored the theme; and each one was written out again at every call site,
 * so the padding, the text size and the dark-mode pairing drifted — three
 * different ambers, four different paddings, and several with no dark variant
 * for the ink at all.
 *
 * Not `Alert`. That component hardcodes `role="alert"`, which is an assertive
 * live region: correct for something that appears in response to what somebody
 * just did, wrong for a banner that is part of the page at load. An assertive
 * region on load either says nothing useful or interrupts. A Callout is a
 * paragraph in the reading order by default, and takes `live` for the cases
 * that genuinely appear later.
 *
 * The icon is not decoration and is not optional. Colour alone must not carry
 * the difference between "this went well" and "this needs attention" —
 * greyscale printing, colour vision deficiency and forced-colors mode all
 * flatten it. Pass `icon` to say something more specific than the tone.
 */

const ICON: Record<StatusTone, LucideIcon> = {
  good: CheckCircle2,
  warn: AlertTriangle,
  critical: XCircle,
  info: Info,
  neutral: Info,
};

const SIZE = {
  sm: "gap-1.5 px-2 py-1.5 text-xs",
  md: "gap-2 px-3 py-2 text-sm",
  lg: "gap-2.5 px-4 py-3 text-sm",
} as const;

const ICON_SIZE = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-4",
} as const;

export function Callout({
  tone = "warn",
  size = "md",
  icon,
  live,
  className,
  children,
}: {
  /** Defaults to `warn` — by far the commonest of these, and the safe default
   *  if somebody forgets, since an over-flagged note is better than a missed
   *  one. */
  tone?: StatusTone;
  size?: keyof typeof SIZE;
  /** A more specific icon than the tone's, e.g. a paperclip for a missing
   *  receipt. Never null: see the note above on colour as the only channel. */
  icon?: LucideIcon;
  /**
   * Announce this when it appears, for a callout rendered in response to
   * something the person just did. Off by default — a banner that is on the
   * page at load is already in the reading order and needs no live region.
   */
  live?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const Icon = icon ?? ICON[tone];
  return (
    <div
      className={cn(
        "flex items-start rounded-md border",
        SIZE[size],
        className,
      )}
      // Inline because Tailwind cannot build a class name from a runtime
      // value. The border is the ink at low alpha rather than a sixth token —
      // it stays in step with the tone in both themes for nothing.
      style={{
        background: `var(--status-${tone}-surface)`,
        color: `var(--status-${tone})`,
        borderColor: `color-mix(in oklch, var(--status-${tone}) 30%, transparent)`,
      }}
      role={live ? "status" : undefined}
    >
      <Icon
        className={cn("mt-0.5 shrink-0", ICON_SIZE[size])}
        aria-hidden
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
