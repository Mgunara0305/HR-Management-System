import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { globalSearch } from "@/domains/analytics/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Search" };

const TYPE_LABELS: Record<string, string> = {
  employee: "Employee",
  policy: "Policy",
  vacancy: "Vacancy",
  asset: "Asset",
  ticket: "Ticket",
  course: "Course",
  report: "Report",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Search needs no permission of its own — it returns only what the caller's
  // policies already admit — but it does need a signed-in, active account.
  await getAccessContext();

  const params = await searchParams;
  const raw = params.q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  const hits = query.length >= 2 ? await globalSearch(query, 40) : [];

  const grouped = new Map<string, typeof hits>();
  for (const hit of hits) {
    const list = grouped.get(hit.entityType) ?? [];
    list.push(hit);
    grouped.set(hit.entityType, list);
  }

  return (
    <div>
      <PageHeader
        title="Search"
        description="Searches only what you are allowed to open. A record outside your access does not appear here and is not counted in any total."
      />

      <form method="get" className="mb-8 flex max-w-xl gap-2">
        <Input
          name="q"
          placeholder="Name, employee number, policy, asset tag, ticket…"
          defaultValue={query}
          autoFocus
          aria-label="Search"
        />
        <Button type="submit">Search</Button>
      </form>

      {query.length === 0 ? (
        <EmptyState
          title="Search the system"
          description="Employees, policies, vacancies, assets, helpdesk tickets, courses and reports. Disciplinary cases, grievances and whistleblowing reports are deliberately not searchable — a result count alone would disclose that a case exists."
        />
      ) : query.length < 2 ? (
        <EmptyState
          title="Keep typing"
          description="Enter at least two characters."
        />
      ) : hits.length === 0 ? (
        <EmptyState
          title="Nothing found"
          description={`No records matching “${query}” that you have access to.`}
        />
      ) : (
        <div className="space-y-8">
          {[...grouped.entries()].map(([type, list]) => (
            <section key={type}>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                {TYPE_LABELS[type] ?? type} ({list.length})
              </h2>
              <ul className="divide-y rounded-lg border">
                {list.map((hit) => (
                  <li key={`${hit.entityType}-${hit.entityId}`}>
                    <Link
                      href={hit.href}
                      className="flex items-center justify-between gap-4 p-4 transition-colors hover:bg-accent"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{hit.title}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {hit.subtitle}
                        </p>
                      </div>
                      {hit.context ? (
                        <Badge variant="outline" className="shrink-0">
                          {hit.context}
                        </Badge>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
