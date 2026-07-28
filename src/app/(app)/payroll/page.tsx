import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

      {runRows.length === 0 ? (
        <EmptyState
          title="No payroll runs"
          description={
            canProcess
              ? "Start a run for an open period. A run stays in draft until you calculate it, and results become immutable once it is locked."
              : "No payroll runs exist for this company yet."
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ver.</TableHead>
                  <TableHead className="text-right">Employees</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                  <TableHead>Calculated</TableHead>
                  <TableHead>Approved</TableHead>
                  <TableHead>Locked</TableHead>
                  <TableHead className="w-20 text-right">Open</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runRows.map((run) => {
                  const period = periodById.get(run.period_id);
                  const group = groupById.get(run.payroll_group_id);
                  const status = runStatusStyle(run.status);
                  return (
                    <TableRow key={run.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/payroll/${run.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {run.reference}
                        </Link>
                        {group ? (
                          <span className="block text-xs text-muted-foreground">
                            {group.name}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {period ? period.name : "—"}
                        {period ? (
                          <span className="block font-mono text-xs text-muted-foreground">
                            {period.code}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {runTypeLabel(run.run_type)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={status.variant}
                          className={status.className}
                        >
                          {status.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {run.version}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {run.employee_count}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatMoney(run.total_gross, run.currency_code)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatMoney(run.total_net, run.currency_code)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDateTime(run.calculated_at)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDateTime(run.approved_at)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDateTime(run.locked_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="outline" size="xs">
                          <Link href={`/payroll/${run.id}`}>Open</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-3 md:hidden">
            {runRows.map((run) => {
              const period = periodById.get(run.period_id);
              const group = groupById.get(run.payroll_group_id);
              const status = runStatusStyle(run.status);
              return (
                <Link
                  key={run.id}
                  href={`/payroll/${run.id}`}
                  className="rounded-lg border p-3 transition-colors hover:bg-muted/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{run.reference}</span>
                    <Badge variant={status.variant} className={status.className}>
                      {status.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {period ? `${period.name} (${period.code})` : "Period —"} ·{" "}
                    {runTypeLabel(run.run_type)} · v{run.version}
                    {group ? ` · ${group.name}` : ""}
                  </p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Employees
                      </dt>
                      <dd className="tabular-nums">{run.employee_count}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Gross</dt>
                      <dd className="tabular-nums">
                        {formatMoney(run.total_gross, run.currency_code)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Net</dt>
                      <dd className="tabular-nums">
                        {formatMoney(run.total_net, run.currency_code)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Calculated {formatDateTime(run.calculated_at)} · Approved{" "}
                    {formatDateTime(run.approved_at)} · Locked{" "}
                    {formatDateTime(run.locked_at)}
                  </p>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
