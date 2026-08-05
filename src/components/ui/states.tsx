import { AlertTriangle, Lock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The two "nothing to show" cases that are *not* an ordinary empty list.
 *
 * **`EmptyState` is not here.** It already exists in
 * `@/components/shell/page-header` and 85 files use it. A second one would be
 * a competing design system, which is the thing to avoid — these complement it.
 *
 * The distinction is worth keeping because the three cases need different
 * words, and the words imply different actions. "No records" tells a reader to
 * wait or create something. "Not yours to see" tells them to ask somebody.
 * "This failed" tells them to try again. Collapsing them sends people hunting
 * for bugs that are not there, and quietly misrepresents what the system holds.
 */

function Shell({
  icon: Icon,
  title,
  description,
  action,
  tone = "muted",
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tone?: "muted" | "critical";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center",
        tone === "critical" ? "border-destructive/30 bg-destructive/5" : "bg-muted/20",
        className,
      )}
    >
      <span
        className={cn(
          "mb-3 flex size-10 items-center justify-center rounded-full",
          tone === "critical"
            ? "bg-destructive/10 text-destructive"
            : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * The data exists but this reader may not see it.
 *
 * Kept distinct from `EmptyState` on purpose. Telling somebody "no records"
 * when the truth is "not yours to see" sends them hunting for a bug, and it
 * quietly misrepresents what the system holds.
 */
export function RestrictedState({
  what = "this information",
  className,
}: {
  what?: string;
  className?: string;
}) {
  return (
    <Shell
      icon={Lock}
      title="You do not have access to this"
      description={`Your role does not include permission to view ${what}. Ask an administrator if you need it.`}
      className={className}
    />
  );
}

/**
 * Something failed. Says so, and offers the way out.
 *
 * `retry` should be a real action — a form button posting to the same route,
 * or a client handler calling `router.refresh()`. A message with no way
 * forward is a dead end.
 */
export function ErrorState({
  title = "This could not be loaded",
  description = "Something went wrong on our side. Trying again often works.",
  retry,
  className,
}: {
  title?: string;
  description?: ReactNode;
  retry?: ReactNode;
  className?: string;
}) {
  return (
    <Shell
      icon={AlertTriangle}
      tone="critical"
      title={title}
      description={description}
      action={retry}
      className={className}
    />
  );
}
