/** Small definition-list primitives shared by the profile pages. */

export function FactGrid({ children }: { children: React.ReactNode }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
  );
}

export function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground uppercase tracking-wide">{label}</dt>
      <dd className="mt-0.5 truncate text-sm" title={typeof children === "string" ? children : undefined}>
        {children ?? "—"}
      </dd>
    </div>
  );
}
