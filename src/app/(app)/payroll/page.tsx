import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  runStatusStyle,
  runTypeLabel,
} from "./format";
import {
  NewPayrollRunDialog,
  type GroupOption,
  type PeriodOption,
} from "./payroll-forms";

export const metadata: Metadata = { title: "Payroll runs" };

export default async function PayrollPage() {
  const ctx = await requirePermission(PERMISSIONS.PAYROLL_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const canProcess = ctx.permissions.has(PERMISSIONS.PAYROLL_PROCESS);
  const supabase = await getServerSupabase();

  const [{ data: runs }, { data: groups }, { data: periods }] =
    await Promise.all([
      supabase
        .from("payroll_runs")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("payroll_groups")
        .select("id, code, name, frequency, currency_code, is_archived")
        .eq("company_id", activeCompany.id)
        .order("code"),
      supabase
        .from("payroll_periods")
        .select(
          "id, payroll_group_id, code, name, period_start, period_end, payment_date, status",
        )
        .eq("company_id", activeCompany.id)
        .order("period_start", { ascending: false })
        .limit(200),
    ]);

  const runRows = runs ?? [];
  const groupRows = groups ?? [];
  const periodRows = periods ?? [];

  const groupById = new Map(groupRows.map((group) => [group.id, group]));
  const periodById = new Map(periodRows.map((period) => [period.id, period]));

  // Period, group and the badge style resolved once per run. This also
  // replaces a hand-written mobile-card block that showed a different subset
  // of the columns in a different order — one column list produces both now.
  const payrollRows = runRows.map((run) => ({
    run,
    period: periodById.get(run.period_id),
    group: groupById.get(run.payroll_group_id),
    status: runStatusStyle(run.status),
  }));

  const groupOptions: GroupOption[] = groupRows
    .filter((group) => !group.is_archived)
    .map((group) => ({
      id: group.id,
      label: `${group.code} — ${group.name} (${group.frequency}, ${group.currency_code})`,
    }));

  const periodOptions: PeriodOption[] = periodRows
    .filter((period) => period.status === "open")
    .map((period) => ({
      id: period.id,
      groupId: period.payroll_group_id,
      code: period.code,
      label: `${period.name} (${period.code}) · ${formatDate(
        period.period_start,
      )} – ${formatDate(period.period_end)}`,
    }));

  return (
    <div>
      <PageHeader
        title="Payroll runs"
        description={`Calculation, approval and payment of payroll for ${activeCompany.name}.`}
      >
        {canProcess ? (
          <NewPayrollRunDialog
            companyId={activeCompany.id}
            groups={groupOptions}
            periods={periodOptions}
          />
        ) : null}
      </PageHeader>

      <DataTable
        columns={[
          {
            key: "reference",
            header: "Reference",
            hideLabelInCard: true,
            cell: (r) => (
              <>
                <Link
                  href={`/payroll/${r.run.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {r.run.reference}
                </Link>
                {r.group ? (
                  <span className="block text-xs text-muted-foreground">
                    {r.group.name}
                  </span>
                ) : null}
              </>
            ),
          },
          {
            key: "period",
            header: "Period",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {r.period ? r.period.name : "—"}
                {r.period ? (
                  <span className="block font-mono text-xs text-muted-foreground">
                    {r.period.code}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            key: "type",
            header: "Type",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {runTypeLabel(r.run.run_type)}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "version",
            header: "Ver.",
            align: "right",
            cell: (r) => <span className="tabular-nums">{r.run.version}</span>,
          },
          {
            key: "employees",
            header: "Employees",
            align: "right",
            cell: (r) => (
              <span className="tabular-nums">{r.run.employee_count}</span>
            ),
          },
          {
            key: "gross",
            header: "Gross",
            align: "right",
            cell: (r) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatMoney(r.run.total_gross, r.run.currency_code)}
              </span>
            ),
          },
          {
            key: "net",
            header: "Net",
            align: "right",
            cell: (r) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatMoney(r.run.total_net, r.run.currency_code)}
              </span>
            ),
          },
          // The three lifecycle stamps are the widest part of this table and
          // the least often read. They stay in the card layout, which lists
          // them down the page rather than across it.
          {
            key: "calculated",
            header: "Calculated",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {formatDateTime(r.run.calculated_at)}
              </span>
            ),
          },
          {
            key: "approved",
            header: "Approved",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {formatDateTime(r.run.approved_at)}
              </span>
            ),
          },
          {
            key: "locked",
            header: "Locked",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {formatDateTime(r.run.locked_at)}
              </span>
            ),
          },
          {
            key: "open",
            header: "Open",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <Button asChild variant="outline" size="xs">
                <Link href={`/payroll/${r.run.id}`}>Open</Link>
              </Button>
            ),
          },
        ]}
        rows={payrollRows}
        rowKey={(r) => r.run.id}
        params={{
          page: 1,
          pageSize: Math.max(payrollRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/payroll"
        total={payrollRows.length}
        caption="Payroll runs"
        emptyTitle="No payroll runs"
        emptyDescription={
          canProcess
            ? "Start a run for an open period. A run stays in draft until you calculate it, and results become immutable once it is locked."
            : "No payroll runs exist for this company yet."
        }
      />
    </div>
  );
}
