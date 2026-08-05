"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Search and filters above a table.
 *
 * The only client component in the table stack. Everything else — sorting,
 * paging, the rows themselves — is server-rendered and driven by links; this
 * exists because a text input needs to debounce, and because a stale request
 * must be able to lose to a newer one.
 *
 * Typing updates the URL, which re-runs the server component. `useTransition`
 * keeps the previous rows on screen while that happens, so the table dims
 * rather than collapsing to a skeleton on every keystroke.
 */
type FilterBarProps = {
  placeholder?: string;
  /** Selects and toggles. Each should push its own parameter on change. */
  children?: React.ReactNode;
  className?: string;
};

/**
 * The Suspense boundary is not optional.
 *
 * `useSearchParams()` reads nothing during a prerender and the real query on
 * the client. Without a boundary those two renders disagree and React throws a
 * hydration mismatch — #418, and only in a production build, because dev
 * renders this path differently. It cost a bisect to find: the harness
 * reported it as "some page, some role" until it was taught to log the URL.
 *
 * Wrapped here rather than at each call site, so no page has to remember.
 * Children render inside the boundary too, since `FilterSelect` reads the same
 * hook.
 */
export function FilterBar(props: FilterBarProps) {
  return (
    <Suspense fallback={<FilterBarFallback {...props} />}>
      <FilterBarInner {...props} />
    </Suspense>
  );
}

/** Same shape, no hooks — so the boundary does not shift the layout. */
function FilterBarFallback({ placeholder = "Search…", className }: FilterBarProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="relative min-w-0 flex-1 sm:max-w-xs">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input type="search" placeholder={placeholder} aria-label={placeholder} className="pl-8" disabled />
      </div>
    </div>
  );
}

function FilterBarInner({
  placeholder = "Search…",
  children,
  className,
}: FilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const urlQuery = searchParams.get("q") ?? "";
  const [value, setValue] = useState(urlQuery);
  const [syncedFrom, setSyncedFrom] = useState(urlQuery);
  const firstRender = useRef(true);

  // Follow the URL when it changes from outside — a cleared filter, the back
  // button — without fighting the user mid-keystroke.
  //
  // Adjusted during render rather than in an effect. Syncing state to a prop
  // in `useEffect` renders once with the stale value and then again with the
  // right one, which is both a wasted pass and a visible flicker on a
  // controlled input.
  if (urlQuery !== syncedFrom) {
    setSyncedFrom(urlQuery);
    setValue(urlQuery);
  }

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (value === urlQuery) return;

    // 300ms: long enough that a typed word is one request rather than five,
    // short enough not to feel laggy.
    const t = setTimeout(() => {
      const next = new URLSearchParams(searchParams.toString());
      if (value) next.set("q", value);
      else next.delete("q");
      // A new search belongs on page one.
      next.delete("page");
      startTransition(() => {
        router.replace(next.toString() ? `${pathname}?${next}` : pathname, {
          scroll: false,
        });
      });
    }, 300);
    return () => clearTimeout(t);
    // `searchParams` is intentionally excluded: including it restarts the
    // timer every time the URL settles, which never lets the debounce fire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, urlQuery, pathname, router]);

  const clearHref = (() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("q");
    next.delete("page");
    return next.toString() ? `${pathname}?${next}` : pathname;
  })();

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        // Dimmed while the server catches up — the rows stay readable.
        pending && "opacity-70 transition-opacity",
        className,
      )}
    >
      <div className="relative min-w-0 flex-1 sm:max-w-xs">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="pl-8"
        />
      </div>

      {children}

      {urlQuery && (
        <Link
          href={clearHref}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X className="size-3.5" aria-hidden />
          Clear
        </Link>
      )}

      {/* Announced, not just dimmed. */}
      <span aria-live="polite" className="sr-only">
        {pending ? "Updating results" : ""}
      </span>
    </div>
  );
}

/**
 * A dropdown filter that writes straight to the URL.
 *
 * No debounce and no submit button: a select changes once, deliberately, so it
 * navigates on change. The previous pattern here was a GET form needing an
 * explicit submit, which meant choosing a department did nothing until you
 * found the button.
 */
export function FilterSelect({
  name,
  label,
  value,
  options,
  allLabel,
}: {
  /** Search parameter to set. */
  name: string;
  /** Accessible name; not shown, the placeholder option carries the visible text. */
  label: string;
  value: string;
  options: { value: string; label: string }[];
  allLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  return (
    <select
      aria-label={label}
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = new URLSearchParams(searchParams.toString());
        if (e.target.value) next.set(name, e.target.value);
        else next.delete(name);
        // Narrowing the filter almost always shortens the result set.
        next.delete("page");
        startTransition(() => {
          router.replace(next.toString() ? `${pathname}?${next}` : pathname, {
            scroll: false,
          });
        });
      }}
      className="border-input h-8 min-w-0 rounded-lg border bg-transparent px-2.5 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
    >
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
