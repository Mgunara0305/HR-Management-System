import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  fetchOrgForest,
  fetchVacantPositions,
} from "@/domains/employees/org-queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { OrgChartTree } from "./org-chart-tree";

export const metadata: Metadata = { title: "Organisation chart" };

export default async function OrgChartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.EMPLOYEES_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const supabase = await getServerSupabase();
  const departmentId = params.department || undefined;

  const [forest, vacancies, { data: departments }] = await Promise.all([
    fetchOrgForest({ companyId: activeCompany.id, departmentId }),
    fetchVacantPositions(activeCompany.id),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  const filteredDepartmentName = departmentId
    ? ((departments ?? []).find((d) => d.id === departmentId)?.name ?? null)
    : null;

  return (
    <div>
      <PageHeader
        title="Organisation chart"
        description={
          departmentId
            ? `${forest.visibleCount} of ${forest.totalEmployees} active employees shown${filteredDepartmentName ? ` for ${filteredDepartmentName} (including reporting lines)` : ""} in ${activeCompany.name}.`
            : `${forest.totalEmployees} active employee${forest.totalEmployees === 1 ? "" : "s"} in ${activeCompany.name}.`
        }
      >
        <Button asChild variant="outline">
          <Link href="/employees">Directory</Link>
        </Button>
      </PageHeader>

      {/* Server-side department filter via plain GET form */}
      <form className="mb-4 flex flex-wrap items-center gap-2" method="get">
        <select
          name="department"
          defaultValue={departmentId ?? ""}
          aria-label="Department"
          className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs sm:w-64"
        >
          <option value="">All departments</option>
          {(departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        {departmentId ? (
          <Button asChild variant="ghost">
            <Link href="/employees/org-chart">Clear</Link>
          </Button>
        ) : null}
      </form>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {forest.roots.length === 0 ? (
            <EmptyState
              title="No employees to chart"
              description={
                departmentId
                  ? "No active employees have a primary assignment in this department."
                  : "Active employees appear here once their records are finalised."
              }
            />
          ) : (
            <OrgChartTree roots={forest.roots} />
          )}
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Vacant positions</CardTitle>
              <CardDescription>
                Positions with approved headcount not yet filled.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {vacancies.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  All positions with approved headcount are filled.
                </p>
              ) : (
                <ul className="grid gap-2.5">
                  {vacancies.map((v) => (
                    <li
                      key={v.positionId}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate">{v.title}</span>
                      <Badge variant="outline" className="shrink-0">
                        {v.filled} of {v.approved} filled
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
