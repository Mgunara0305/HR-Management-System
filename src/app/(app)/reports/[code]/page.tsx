import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAccessContext, requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import {
  getReport,
  runReport,
  sanitiseParameters,
  REPORT_ROW_CAP,
} from "@/domains/analytics/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { ExportButton } from "./export-button";

type Params = { code: string };
type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { code } = await params;
  const report = await getReport(code);
  return { title: report?.name ?? "Report" };
}

/** Which filters a report actually takes, so the form matches the function. */
const FILTERS: Record<string, ("dates" | "asOf" | "withinDays")[]> = {
  headcount: ["asOf"],
  joiners_leavers: ["dates"],
  contract_expiry: ["withinDays"],
  leave_balances: [],
  safety_incidents: ["dates"],
  training_expiry: ["withinDays"],
  asset_register: [],
  payroll_summary: [],
};

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  await requirePermission(PERMISSIONS.REPORTS_READ);

  const { code } = await params;
  const search = await searchParams;
  const report = await getReport(code);
  if (!report) notFound();

  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;

  const company = await getActiveCompany(await getAccessContext());
  const parameters = sanitiseParameters({
    p_as_of: first(search.p_as_of),
    p_from: first(search.p_from),
    p_to: first(search.p_to),
    p_within_days: first(search.p_within_days),
  });
  if (company?.id) parameters.p_company = company.id;

  // The report is run under the caller's own row level security. If they hold
  // the catalogue's required permission but the policies show them nothing,
  // that is a correct empty result, not an error.
  let rows: Record<string, unknown>[] = [];
  let columns: string[] = [];
  let rowCount = 0;
  let truncated = false;
  let failure: string | null = null;

  try {
    const { result } = await runReport(code, parameters);
    rows = result.rows;
    columns = result.columns;
    rowCount = result.rowCount;
    truncated = result.truncated;
  } catch (error) {
    failure = error instanceof Error ? error.message : "The report could not run.";
  }

  const filters = FILTERS[code] ?? [];
  const keyedRows = rows.map((row, index) => ({ index, row }));

  return (
    <div>
      <PageHeader title={report.name} description={report.description}>
        <Button variant="outline" asChild>
          <Link href="/reports">All reports</Link>
        </Button>
        {report.supportsCsv ? (
          <ExportButton
            code={report.code}
            parameters={Object.fromEntries(
              Object.entries(parameters).map(([k, v]) => [k, String(v)]),
            )}
          />
        ) : null}
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="outline">{report.dataCategory}</Badge>
        <span>
          Runs as you — rows you are not entitled to see are not included and
          not counted.
        </span>
      </div>

      {filters.length > 0 ? (
        <form className="mb-6 flex flex-wrap items-end gap-3" method="get">
          {filters.includes("asOf") ? (
            <div className="grid gap-1.5">
              <Label htmlFor="p_as_of">As at</Label>
              <Input
                id="p_as_of"
                name="p_as_of"
                type="date"
                defaultValue={(parameters.p_as_of as string) ?? ""}
              />
            </div>
          ) : null}
          {filters.includes("dates") ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="p_from">From</Label>
                <Input
                  id="p_from"
                  name="p_from"
                  type="date"
                  defaultValue={(parameters.p_from as string) ?? ""}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="p_to">To</Label>
                <Input
                  id="p_to"
                  name="p_to"
                  type="date"
                  defaultValue={(parameters.p_to as string) ?? ""}
                />
              </div>
            </>
          ) : null}
          {filters.includes("withinDays") ? (
            <div className="grid gap-1.5">
              <Label htmlFor="p_within_days">Within days</Label>
              <Input
                id="p_within_days"
                name="p_within_days"
                type="number"
                min={0}
                max={3650}
                defaultValue={String(parameters.p_within_days ?? 90)}
              />
            </div>
          ) : null}
          <Button type="submit">Apply</Button>
        </form>
      ) : null}

      {failure ? (
        <EmptyState
          title="The report could not run"
          description={failure}
        />
      ) : (
        <>
          {/* A report's shape is not known until it runs, so the columns are
              built from the result rather than written out. Everything is a
              plain value — no status vocabulary to tone, and no row links. */}
          <DataTable
            columns={columns.map((c) => ({
              key: c,
              header: (
                <span className="whitespace-nowrap capitalize">
                  {c.replaceAll("_", " ")}
                </span>
              ),
              cell: (r: { index: number; row: Record<string, unknown> }) => (
                <span className="whitespace-nowrap">{formatCell(r.row[c])}</span>
              ),
            }))}
            rows={keyedRows}
            // Report rows carry no id of their own, so position is the only
            // stable key. It is stamped on once rather than found per row —
            // `rows.indexOf(row)` inside the key would be quadratic, and this
            // list runs to REPORT_ROW_CAP.
            rowKey={(r) => String(r.index)}
            // The cap is applied by the query, and `rowCount` is the true
            // total, so the range label below tells the truth about both.
            params={{
              page: 1,
              pageSize: Math.max(keyedRows.length, 1),
              query: "",
              sort: null,
              direction: "asc",
            }}
            searchParams={undefined}
            pathname={`/reports/${code}`}
            total={keyedRows.length}
            caption={`${report.name} results`}
            emptyTitle="Nothing to show"
            emptyDescription="This report returned no rows for you. That may mean there is nothing to report, or that the records it covers are outside what you can see."
          />
          <p className="mt-3 text-sm text-muted-foreground">
            {truncated
              ? `Showing the first ${REPORT_ROW_CAP} of ${rowCount} rows. Export to get all of them.`
              : `${rowCount} ${rowCount === 1 ? "row" : "rows"}.`}
          </p>
        </>
      )}
    </div>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
