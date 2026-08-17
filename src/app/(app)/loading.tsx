import { Skeleton } from "@/components/ui/skeleton";

export default function AppLoading() {
  return (
    // `role="status"` is load-bearing, not decoration. A bare div is `generic`,
    // and ARIA prohibits naming a generic element — so `aria-label` on it was
    // both a WCAG failure and silently ineffective: nothing announced that the
    // page was loading. The role makes it a polite live region, which is what
    // the label was reaching for. Missed by every earlier audit because this
    // markup only exists while a page streams; axe caught it on two of six
    // routes in one run and neither of them in the next.
    <div
      className="grid gap-6"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="grid gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
