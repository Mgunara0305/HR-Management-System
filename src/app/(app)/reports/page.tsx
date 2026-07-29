import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { listReports, listMetrics } from "@/domains/analytics/queries";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Reports" };

const CATEGORY_LABELS: Record<string, string> = {
  people: "People",
  time: "Time and leave",
  payroll: "Payroll",
  talent: "Talent",
  relations: "Employee relations",
  safety: "Health and safety",
  operations: "Operations",
  compliance: "Compliance",
  general: "General",
};

export default async function ReportsPage() {
  await requirePermission(PERMISSIONS.REPORTS_READ);

  const [reports, metrics] = await Promise.all([listReports(), listMetrics()]);

  // The catalogue is readable by anyone; whether you can *run* a report is a
  // separate question the report itself answers. Showing the whole catalogue
  // with its definitions is deliberate — knowing that a headcount report
  // exists, and what it counts, is not sensitive.
  const byCategory = new Map<string, typeof reports>();
  for (const r of reports) {
    const list = byCategory.get(r.category) ?? [];
    list.push(r);
    byCategory.set(r.category, list);
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Every report runs as you. Two people running the same report see different rows, because each sees only what they are entitled to."
      />

      {reports.length === 0 ? (
        <EmptyState
          title="No reports"
          description="The report catalogue is empty."
        />
      ) : (
        <div className="space-y-8">
          {[...byCategory.entries()].map(([category, list]) => (
            <section key={category}>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                {CATEGORY_LABELS[category] ?? category}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((report) => (
                  <Link
                    key={report.code}
                    href={`/reports/${report.code}`}
                    className="block rounded-lg border p-4 transition-colors hover:bg-accent"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{report.name}</span>
                      <Badge variant="outline" className="shrink-0 text-xs">
                        {report.dataCategory}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {report.description}
                    </p>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Requires {report.requiredPermission}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <section className="mt-10">
        <h2 className="mb-1 text-lg font-semibold">What the figures mean</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Every metric carries its definition and its method. A number without
          these is not reportable — &ldquo;23 absences&rdquo; means nothing until
          you know whether it counts days or occurrences.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {metrics.map((m) => (
            <Card key={m.code}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                  <span>{m.name}</span>
                  <Badge variant="secondary" className="text-xs font-normal">
                    {m.unit}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>{m.definition}</p>
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">Method: </span>
                  {m.method}
                </p>
                {m.minimumPopulation ? (
                  <p className="text-muted-foreground">
                    Withheld below {m.minimumPopulation} underlying records, so
                    a small group cannot be identified.
                  </p>
                ) : null}
                {m.caveat ? (
                  <p className="rounded-md bg-muted p-2 text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Read with care:{" "}
                    </span>
                    {m.caveat}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
