import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ChevronRight } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type {
  PayrollDeductionRow,
  PayrollEarningRow,
  PayrollEmployerContributionRow,
} from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  approvalActionLabel,
  capitalise,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  humanise,
  plural,
  runStatusStyle,
  runTypeLabel,
  severityStyle,
  SEVERITY_ORDER,
} from "../format";
import { AcknowledgeExceptionDialog, RunStageActions } from "./run-actions";
import {
  DownloadBankFileButton,
  GenerateBankBatchButton,
  GenerateJournalButton,
  GeneratePayslipsButton,
  PublishPayslipsButton,
} from "./output-actions";

export const metadata: Metadata = { title: "Payroll run" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Shared column template so the header row and every result row line up. */
const RESULT_GRID =
  "grid grid-cols-[9rem_minmax(11rem,1fr)_repeat(5,minmax(6rem,8rem))] items-baseline gap-2 px-3 py-2";

interface DetailLine {
  id: string;
  code: string;
  description: string;
  amount: string | number;
  meta?: string;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function LineGroup({
  title,
  lines,
  currency,
  emptyLabel,
}: {
  title: string;
  lines: DetailLine[];
  currency: string;
  emptyLabel: string;
}) {
  return (
    <div className="rounded-md border bg-background">
      <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
        {title}
      </p>
      {lines.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="divide-y">
          {lines.map((line) => (
            <li
              key={line.id}
              className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-sm"
            >
              <span>
                <span className="font-mono text-xs text-muted-foreground">
                  {line.code}
                </span>{" "}
                {line.description}
                {line.meta ? (
                  <span className="block text-xs text-muted-foreground">
                    {line.meta}
                  </span>
                ) : null}
              </span>
              <span className="tabular-nums">
                {formatMoney(line.amount, currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function groupBySnapshot<T extends { snapshot_id: string }>(
  rows: T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const existing = map.get(row.snapshot_id);
    if (existing) existing.push(row);
    else map.set(row.snapshot_id, [row]);
  }
  return map;
}

export default async function PayrollRunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.PAYROLL_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: run } = await supabase
    .from("payroll_runs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides runs outside the caller's payroll scope; treat them as missing.
  if (!run) notFound();

  const canProcess = ctx.permissions.has(PERMISSIONS.PAYROLL_PROCESS);
  const canApprove = ctx.permissions.has(PERMISSIONS.PAYROLL_APPROVE);
  const canReopen = ctx.permissions.has(PERMISSIONS.PAYROLL_REOPEN);
  const canExport = ctx.permissions.has(PERMISSIONS.PAYROLL_EXPORT);
  const currency = run.currency_code;

  const [
    { data: period },
    { data: group },
    { data: snapshots },
    { data: earnings },
    { data: deductions },
    { data: contributions },
    { data: exceptions },
    { data: approvals },
    { data: reconciliation, error: reconciliationError },
    { data: payslips },
    { data: batches },
    { data: journals },
  ] = await Promise.all([
    supabase
      .from("payroll_periods")
      .select("*")
      .eq("id", run.period_id)
      .maybeSingle(),
    supabase
      .from("payroll_groups")
      .select("*")
      .eq("id", run.payroll_group_id)
      .maybeSingle(),
    supabase
      .from("payroll_employee_snapshots")
      .select("*")
      .eq("run_id", run.id)
      .order("full_name"),
    supabase
      .from("payroll_earnings")
      .select("*")
      .eq("run_id", run.id)
      .order("code"),
    supabase
      .from("payroll_deductions")
      .select("*")
      .eq("run_id", run.id)
      .order("code"),
    supabase
      .from("payroll_employer_contributions")
      .select("*")
      .eq("run_id", run.id)
      .order("code"),
    supabase
      .from("payroll_exceptions")
      .select("*")
      .eq("run_id", run.id)
      .order("created_at"),
    supabase
      .from("payroll_approvals")
      .select("*")
      .eq("run_id", run.id)
      .order("acted_at", { ascending: false }),
    supabase.rpc("reconcile_payroll_run", { p_run: run.id }),
    supabase.from("payslips").select("id, published").eq("run_id", run.id),
    supabase
      .from("bank_payment_batches")
      .select("*")
      .eq("run_id", run.id)
      .order("generated_at", { ascending: false }),
    supabase
      .from("accounting_journals")
      .select("*")
      .eq("run_id", run.id)
      .order("created_at", { ascending: false }),
  ]);

  const snapshotRows = snapshots ?? [];
  const exceptionRows = exceptions ?? [];
  const approvalRows = approvals ?? [];
  const payslipRows = payslips ?? [];
  const latestBatch = (batches ?? [])[0] ?? null;
  const latestJournal = (journals ?? [])[0] ?? null;

  const actorIds = [
    ...new Set([
      ...approvalRows.map((approval) => approval.actor_id),
      ...exceptionRows
        .map((exception) => exception.acknowledged_by)
        .filter((value): value is string => value !== null),
    ]),
  ];

  const [{ data: actors }, { data: journalLines }] = await Promise.all([
    actorIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", actorIds)
      : Promise.resolve({ data: [] }),
    latestJournal
      ? supabase
          .from("accounting_journal_lines")
          .select("*")
          .eq("journal_id", latestJournal.id)
          .order("line_no")
      : Promise.resolve({ data: [] }),
  ]);

  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const earningsBySnapshot = groupBySnapshot<PayrollEarningRow>(earnings ?? []);
  const deductionsBySnapshot = groupBySnapshot<PayrollDeductionRow>(
    deductions ?? [],
  );
  // A levy charged on the whole wage bill (ZIMDEF and similar) belongs to the
  // run rather than to any employee, so it has no snapshot. Those are shown
  // separately as an employer cost; folding them into a person's payslip would
  // say they were deducted from that person, which they were not.
  const employeeContributions = (contributions ?? []).filter(
    (c): c is PayrollEmployerContributionRow & { snapshot_id: string } =>
      c.snapshot_id !== null,
  );
  const runLevelContributions = (contributions ?? []).filter(
    (c) => c.snapshot_id === null,
  );
  const contributionsBySnapshot =
    groupBySnapshot<PayrollEmployerContributionRow & { snapshot_id: string }>(
      employeeContributions,
    );

  const runLevelTotal = runLevelContributions.reduce(
    (sum, c) => sum + Number(c.amount ?? 0),
    0,
  );

  const snapshotNameById = new Map(
    snapshotRows.map((snapshot) => [snapshot.id, snapshot.full_name]),
  );
  const employeeNameById = new Map(
    snapshotRows.map((snapshot) => [snapshot.employee_id, snapshot.full_name]),
  );
  const exceptionEmployeeName = (exception: {
    snapshot_id: string | null;
    employee_id: string | null;
  }): string =>
    (exception.snapshot_id
      ? snapshotNameById.get(exception.snapshot_id)
      : undefined) ??
    (exception.employee_id
      ? employeeNameById.get(exception.employee_id)
      : undefined) ??
    "Whole run";

  const openBlockers = exceptionRows.filter(
    (exception) => exception.severity === "blocker" && exception.status === "open",
  ).length;

  const status = runStatusStyle(run.status);
  const reconciliationRows = reconciliation ?? [];
  const reconciled =
    reconciliationRows.length > 0 && reconciliationRows.every((row) => row.ok);
  const publishedPayslips = payslipRows.filter(
    (payslip) => payslip.published,
  ).length;
  const journalLineRows = journalLines ?? [];
  const journalBalanced = latestJournal
    ? Math.abs(Number(latestJournal.total_debit) - Number(latestJournal.total_credit)) <
      0.01
    : false;
  const outputsAvailable = run.status === "locked" || run.status === "paid";

  // A run calculated on rates that are still placeholders or unapproved is a
  // test result. The database refuses to approve, lock, pay, publish, journal
  // or report it — and it must also *look* like a test wherever it is shown,
  // because an unmarked figure gets screenshotted into a meeting.
  const [{ data: disclaimer }, { data: uncommissioned }] = await Promise.all([
    supabase.rpc("payroll_run_disclaimer", { p_run: run.id }),
    supabase.rpc("uncommissioned_rules_for_run", { p_run: run.id }),
  ]);

  return (
    <div>
      <PageHeader
        title={run.reference}
        description={
          period
            ? `${period.name} (${period.code}) · ${formatDate(
                period.period_start,
              )} – ${formatDate(period.period_end)} · paid ${formatDate(
                period.payment_date,
              )}`
            : "Period unavailable"
        }
      >
        <Button asChild variant="ghost">
          <Link href="/payroll">← All runs</Link>
        </Button>
      </PageHeader>

      {disclaimer ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-amber-500/60 bg-amber-500/10 p-4"
        >
          <p className="flex items-center gap-2 font-semibold tracking-tight text-amber-800 dark:text-amber-400">
            <AlertTriangle className="size-5 shrink-0" aria-hidden />
            {disclaimer}
          </p>
          <p className="mt-2 text-sm text-amber-900/80 dark:text-amber-300/80">
            Every figure below was calculated from rates that have not been
            commissioned. They may not be paid, published to employees, or
            submitted to any authority.
            {Array.isArray(uncommissioned) && uncommissioned.length > 0 ? (
              <>
                {" "}Outstanding:{" "}
                {(uncommissioned as { code: string; reason: string }[])
                  .map((r) => `${r.code} (${r.reason})`)
                  .join(", ")}
                .
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">v{run.version}</Badge>
        <Badge variant="outline">{runTypeLabel(run.run_type)}</Badge>
        <Badge variant="outline">{currency}</Badge>
        <span className="text-sm text-muted-foreground">
          {group ? `${group.code} — ${group.name}` : "Payroll group unavailable"}
        </span>
      </div>

      <div className="mb-6">
        <RunStageActions
          runId={run.id}
          status={run.status}
          canProcess={canProcess}
          canApprove={canApprove}
          canReopen={canReopen}
        />
      </div>

      <div className="grid gap-6">
        {/* Control totals */}
        <Card>
          <CardHeader>
            <CardTitle>Control totals</CardTitle>
            <CardDescription>
              Recomputed on every calculation and frozen when the run is locked.
              {run.calculated_at
                ? ` Last calculated ${formatDateTime(run.calculated_at)}.`
                : " This run has not been calculated yet."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Employees" value={formatQuantity(run.employee_count, 0)} />
              <Stat label="Gross" value={formatMoney(run.total_gross, currency)} />
              <Stat
                label="Taxable"
                value={formatMoney(run.total_taxable, currency)}
              />
              <Stat
                label="Deductions"
                value={formatMoney(run.total_deductions, currency)}
              />
              <Stat
                label="Employer contributions"
                value={formatMoney(run.total_employer, currency)}
              />
              <Stat label="Net pay" value={formatMoney(run.total_net, currency)} />
              <Stat
                label="Cost to company"
                value={formatMoney(run.total_cost, currency)}
              />
              <Stat
                label="Payment reference"
                value={run.payment_reference ?? "—"}
              />
            </dl>

            {runLevelContributions.length > 0 ? (
              <div className="mt-6 border-t pt-4">
                <h3 className="text-sm font-medium">
                  Employer levies on the wage bill
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Charged on the run as a whole rather than on any individual,
                  and deducted from nobody&rsquo;s pay. Included in employer
                  contributions and cost to company above.
                </p>
                <dl className="mt-3 space-y-1">
                  {runLevelContributions.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-baseline justify-between gap-4 text-sm"
                    >
                      <dt>
                        {c.description}
                        <span className="ml-2 text-xs text-muted-foreground">
                          on {formatMoney(c.basis_amount, currency)}
                        </span>
                      </dt>
                      <dd className="font-medium tabular-nums">
                        {formatMoney(c.amount, currency)}
                      </dd>
                    </div>
                  ))}
                  <div className="flex items-baseline justify-between gap-4 border-t pt-1 text-sm font-semibold">
                    <dt>Total</dt>
                    <dd className="tabular-nums">
                      {formatMoney(runLevelTotal, currency)}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Reconciliation */}
        <Card>
          <CardHeader>
            <CardTitle>Reconciliation</CardTitle>
            <CardDescription>
              The stored control totals checked against the sum of the detail
              lines, straight from the database.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {reconciliationError ? (
              <p className="text-sm text-destructive">
                Reconciliation could not be run: {reconciliationError.message}
              </p>
            ) : reconciliationRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing to reconcile until the run has been calculated.
              </p>
            ) : (
              <div className="grid gap-3">
                {reconciled ? (
                  <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                    All {reconciliationRows.length} checks pass — control totals
                    agree with the detail.
                  </p>
                ) : (
                  <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {
                      reconciliationRows.filter((row) => !row.ok).length
                    }{" "}
                    check(s) fail. Recalculate the run and investigate before
                    submitting it.
                  </p>
                )}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Check</TableHead>
                        <TableHead className="text-right">Expected</TableHead>
                        <TableHead className="text-right">Actual</TableHead>
                        <TableHead className="text-right">Difference</TableHead>
                        <TableHead className="w-20 text-right">Result</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reconciliationRows.map((row) => {
                        // The headcount check counts people, not money.
                        const isCount = row.check_name
                          .toLowerCase()
                          .includes("headcount");
                        const render = (value: number) =>
                          isCount
                            ? formatQuantity(value, 0)
                            : formatMoney(value, currency);
                        return (
                          <TableRow key={row.check_name}>
                            <TableCell>{row.check_name}</TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {render(row.expected)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {render(row.actual)}
                            </TableCell>
                            <TableCell
                              className={`text-right whitespace-nowrap tabular-nums ${
                                row.ok ? "" : "font-medium text-destructive"
                              }`}
                            >
                              {render(row.difference)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Badge
                                variant={row.ok ? "secondary" : "destructive"}
                              >
                                {row.ok ? "OK" : "FAIL"}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Exceptions */}
        <Card>
          <CardHeader>
            <CardTitle>Exceptions</CardTitle>
            <CardDescription>
              Anomalies raised by the calculation, grouped by severity.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {exceptionRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No exceptions were raised for this run.
              </p>
            ) : (
              <div className="grid gap-4">
                {openBlockers > 0 ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      {plural(openBlockers, "blocker")} must be acknowledged or
                      resolved before submission — the database refuses to submit
                      a run with open blockers.
                    </span>
                  </div>
                ) : null}

                {SEVERITY_ORDER.map((severity) => {
                  const bySeverity = exceptionRows.filter(
                    (exception) => exception.severity === severity,
                  );
                  if (bySeverity.length === 0) return null;
                  const style = severityStyle(severity);
                  return (
                    <section key={severity} className="grid gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-medium">
                        <Badge variant={style.variant} className={style.className}>
                          {style.label}
                        </Badge>
                        <span className="text-muted-foreground">
                          {plural(bySeverity.length, "exception")}
                        </span>
                      </h3>
                      <ul
                        className={`divide-y rounded-lg border ${
                          severity === "blocker" ? "border-destructive/40" : ""
                        }`}
                      >
                        {bySeverity.map((exception) => (
                          <li
                            key={exception.id}
                            className="flex flex-wrap items-start justify-between gap-3 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm">
                                <span className="font-mono text-xs text-muted-foreground">
                                  {exception.code}
                                </span>{" "}
                                <span className="font-medium">
                                  {exceptionEmployeeName(exception)}
                                </span>
                              </p>
                              <p className="text-sm text-muted-foreground">
                                {exception.message}
                              </p>
                              {exception.status !== "open" ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {capitalise(humanise(exception.status))}
                                  {exception.acknowledged_by
                                    ? ` by ${
                                        actorNameById.get(
                                          exception.acknowledged_by,
                                        ) ?? "a payroll administrator"
                                      }`
                                    : ""}
                                  {exception.acknowledged_at
                                    ? ` on ${formatDateTime(exception.acknowledged_at)}`
                                    : ""}
                                  {exception.note ? ` — ${exception.note}` : ""}
                                </p>
                              ) : null}
                            </div>
                            <div className="shrink-0">
                              {exception.status === "open" ? (
                                canProcess ? (
                                  <AcknowledgeExceptionDialog
                                    exceptionId={exception.id}
                                    code={exception.code}
                                    employeeName={exceptionEmployeeName(exception)}
                                    message={exception.message}
                                    severityLabel={style.label}
                                  />
                                ) : (
                                  <Badge variant="outline">Open</Badge>
                                )
                              ) : (
                                <Badge variant="secondary">
                                  {capitalise(humanise(exception.status))}
                                </Badge>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Employee results */}
        <Card>
          <CardHeader>
            <CardTitle>Employee results</CardTitle>
            <CardDescription>
              Every employee in the run. Expand a row for the full payslip
              preview — earnings, deductions and employer contributions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {snapshotRows.length === 0 ? (
              <EmptyState
                title="No results yet"
                description="Calculate the run to produce per-employee snapshots."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <div className="min-w-[56rem]">
                  <div
                    className={`${RESULT_GRID} border-b bg-muted/50 text-xs font-medium text-muted-foreground`}
                  >
                    <span>Employee no.</span>
                    <span>Name</span>
                    <span className="text-right">Basic</span>
                    <span className="text-right">Gross</span>
                    <span className="text-right">Taxable</span>
                    <span className="text-right">Deductions</span>
                    <span className="text-right">Net</span>
                  </div>
                  {snapshotRows.map((snapshot) => {
                    const earningLines: DetailLine[] = (
                      earningsBySnapshot.get(snapshot.id) ?? []
                    ).map((line) => ({
                      id: line.id,
                      code: line.code,
                      description: line.description,
                      amount: line.amount,
                      meta: [
                        line.quantity !== null && line.rate !== null
                          ? `${formatQuantity(line.quantity)} × ${formatMoney(
                              line.rate,
                              currency,
                            )}`
                          : null,
                        `taxable ${formatMoney(line.taxable_amount, currency)}`,
                        line.source_type ? humanise(line.source_type) : null,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }));
                    const deductionLines: DetailLine[] = (
                      deductionsBySnapshot.get(snapshot.id) ?? []
                    ).map((line) => ({
                      id: line.id,
                      code: line.code,
                      description: line.description,
                      amount: line.amount,
                      meta: [
                        line.basis_amount !== null
                          ? `basis ${formatMoney(line.basis_amount, currency)}`
                          : null,
                        line.source_type ? humanise(line.source_type) : null,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }));
                    const contributionLines: DetailLine[] = (
                      contributionsBySnapshot.get(snapshot.id) ?? []
                    ).map((line) => ({
                      id: line.id,
                      code: line.code,
                      description: line.description,
                      amount: line.amount,
                      meta:
                        line.basis_amount !== null
                          ? `basis ${formatMoney(line.basis_amount, currency)}`
                          : undefined,
                    }));

                    return (
                      <details
                        key={snapshot.id}
                        className="group border-b last:border-b-0"
                      >
                        <summary
                          className={`${RESULT_GRID} cursor-pointer list-none text-sm hover:bg-muted/40 [&::-webkit-details-marker]:hidden`}
                        >
                          <span className="flex items-center gap-1 font-mono text-xs">
                            <ChevronRight
                              className="size-3.5 shrink-0 transition-transform group-open:rotate-90"
                              aria-hidden
                            />
                            {snapshot.employee_number ?? "—"}
                          </span>
                          <span className="font-medium">{snapshot.full_name}</span>
                          <span className="text-right tabular-nums">
                            {formatMoney(snapshot.basic_salary, snapshot.currency_code)}
                          </span>
                          <span className="text-right tabular-nums">
                            {formatMoney(snapshot.gross, snapshot.currency_code)}
                          </span>
                          <span className="text-right tabular-nums">
                            {formatMoney(snapshot.taxable_gross, snapshot.currency_code)}
                          </span>
                          <span className="text-right tabular-nums">
                            {formatMoney(
                              snapshot.total_deductions,
                              snapshot.currency_code,
                            )}
                          </span>
                          <span className="text-right font-medium tabular-nums">
                            {formatMoney(snapshot.net_pay, snapshot.currency_code)}
                          </span>
                        </summary>

                        <div className="grid gap-3 bg-muted/20 px-3 py-3">
                          <p className="text-xs text-muted-foreground">
                            {snapshot.job_title ?? "No job title"} · days worked{" "}
                            {formatQuantity(snapshot.days_worked)} of{" "}
                            {formatQuantity(snapshot.days_in_period)} · unpaid{" "}
                            {formatQuantity(snapshot.unpaid_days)} · proration{" "}
                            {formatQuantity(snapshot.proration_factor, 4)} ·{" "}
                            {snapshot.bank_name ?? "No bank"}{" "}
                            {snapshot.bank_account_masked ?? ""}
                          </p>
                          <div className="grid gap-3 lg:grid-cols-3">
                            <LineGroup
                              title="Earnings"
                              lines={earningLines}
                              currency={snapshot.currency_code}
                              emptyLabel="No earning lines."
                            />
                            <LineGroup
                              title="Deductions"
                              lines={deductionLines}
                              currency={snapshot.currency_code}
                              emptyLabel="No deduction lines."
                            />
                            <LineGroup
                              title="Employer contributions"
                              lines={contributionLines}
                              currency={snapshot.currency_code}
                              emptyLabel="No employer contributions."
                            />
                          </div>
                          <dl className="grid gap-2 text-xs sm:grid-cols-4">
                            <div>
                              <dt className="text-muted-foreground">
                                Cost to company
                              </dt>
                              <dd className="tabular-nums">
                                {formatMoney(
                                  snapshot.cost_to_company,
                                  snapshot.currency_code,
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted-foreground">YTD gross</dt>
                              <dd className="tabular-nums">
                                {formatMoney(
                                  snapshot.ytd_gross,
                                  snapshot.currency_code,
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted-foreground">YTD tax</dt>
                              <dd className="tabular-nums">
                                {formatMoney(snapshot.ytd_tax, snapshot.currency_code)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted-foreground">YTD net</dt>
                              <dd className="tabular-nums">
                                {formatMoney(snapshot.ytd_net, snapshot.currency_code)}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      </details>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Outputs */}
        {outputsAvailable ? (
          <Card>
            <CardHeader>
              <CardTitle>Outputs</CardTitle>
              <CardDescription>
                Payslips, the bank payment file and the accounting journal are
                produced from the locked results.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6">
                <section className="grid gap-2">
                  <h3 className="text-sm font-medium">Payslips</h3>
                  <p className="text-sm text-muted-foreground">
                    {payslipRows.length === 0
                      ? "No payslips generated yet."
                      : `${plural(payslipRows.length, "payslip")} generated, ${publishedPayslips} published to employees.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {canProcess ? <GeneratePayslipsButton runId={run.id} /> : null}
                    {canApprove ? (
                      <PublishPayslipsButton
                        runId={run.id}
                        disabled={payslipRows.length === 0}
                      />
                    ) : null}
                  </div>
                </section>

                <section className="grid gap-2">
                  <h3 className="text-sm font-medium">Bank payment file</h3>
                  {latestBatch ? (
                    <p className="text-sm text-muted-foreground">
                      {latestBatch.reference} · {plural(latestBatch.item_count, "payment")}{" "}
                      · {formatMoney(latestBatch.total_amount, latestBatch.currency_code)}{" "}
                      · payment date {formatDate(latestBatch.payment_date)} ·{" "}
                      {capitalise(humanise(latestBatch.status))}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No bank batch generated yet. Account numbers never appear on
                      screen — they exist only inside the exported file.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {canApprove ? (
                      <GenerateBankBatchButton
                        runId={run.id}
                        regenerate={latestBatch !== null}
                      />
                    ) : null}
                    {latestBatch && canExport ? (
                      <DownloadBankFileButton batchId={latestBatch.id} />
                    ) : null}
                  </div>
                </section>

                <section className="grid gap-2">
                  <h3 className="text-sm font-medium">Accounting journal</h3>
                  {latestJournal ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <span>
                        {latestJournal.reference} ·{" "}
                        {formatDate(latestJournal.journal_date)} · debit{" "}
                        {formatMoney(latestJournal.total_debit, currency)} · credit{" "}
                        {formatMoney(latestJournal.total_credit, currency)}
                      </span>
                      <Badge variant={journalBalanced ? "secondary" : "destructive"}>
                        {journalBalanced ? "Balanced" : "Unbalanced"}
                      </Badge>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No journal generated yet.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {canApprove ? (
                      <GenerateJournalButton
                        runId={run.id}
                        regenerate={latestJournal !== null}
                      />
                    ) : null}
                  </div>
                  {journalLineRows.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12 text-right">#</TableHead>
                            <TableHead>GL account</TableHead>
                            <TableHead>Description</TableHead>
                            <TableHead className="text-right">Debit</TableHead>
                            <TableHead className="text-right">Credit</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {journalLineRows.map((line) => (
                            <TableRow key={line.id}>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {line.line_no}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {line.gl_account}
                              </TableCell>
                              <TableCell>{line.description}</TableCell>
                              <TableCell className="text-right whitespace-nowrap tabular-nums">
                                {Number(line.debit) === 0
                                  ? "—"
                                  : formatMoney(line.debit, currency)}
                              </TableCell>
                              <TableCell className="text-right whitespace-nowrap tabular-nums">
                                {Number(line.credit) === 0
                                  ? "—"
                                  : formatMoney(line.credit, currency)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : null}
                </section>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Approval history */}
        <Card>
          <CardHeader>
            <CardTitle>Approval history</CardTitle>
            <CardDescription>
              An append-only record of every lifecycle decision on this run.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {approvalRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing has been submitted, approved or locked yet.
              </p>
            ) : (
              <ol className="grid gap-3">
                {approvalRows.map((approval) => (
                  <li key={approval.id} className="flex gap-3">
                    <div
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className="font-medium">
                          {approvalActionLabel(approval.action)}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          ({humanise(approval.stage)} stage) by{" "}
                          {actorNameById.get(approval.actor_id) ?? "Unknown user"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(approval.acted_at)}
                      </p>
                      {approval.comment ? (
                        <p className="mt-1 text-sm">{approval.comment}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
