import { notFound } from "next/navigation";
import { Lock } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type {
  EmployeeBankAccountRow,
  EmployeeCompensationRow,
  EmployeeStatutoryDetailRow,
  PayrollPeriodRow,
  PayrollRunRow,
  PayrollSnapshotRow,
} from "@/lib/database/types";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { employeeDisplayName } from "@/domains/employees/queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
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
import { Fact, FactGrid } from "../facts";
import { ChangeSalaryDialog, UpdateBankDetailsDialog } from "./payroll-forms";

const DECIMAL = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Currency in en-GB; unknown codes degrade to a prefixed plain number. */
function money(
  value: number | string | null | undefined,
  currency?: string | null,
): string {
  const amount = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(amount)) return "—";
  const code = (currency ?? "USD").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return `${code} ${DECIMAL.format(amount)}`;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${DECIMAL.format(amount)}`;
  }
}

/**
 * Never render a full account number. Only the last four digits leave the
 * server, even for callers who hold employees.read_bank.
 */
function maskAccountNumber(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = value.replace(/\s+/g, "");
  if (digits.length <= 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}

const RUN_STATUS_BADGES: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  draft: "outline",
  calculated: "secondary",
  submitted: "secondary",
  approved: "default",
  locked: "default",
  paid: "default",
  archived: "outline",
  cancelled: "destructive",
};

function Restricted({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

export default async function EmployeePayrollPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // RLS decides whether this employee is visible at all.
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();

  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const canReadCompensation =
    ctx.permissions.has(PERMISSIONS.EMPLOYEES_READ_COMPENSATION) ||
    ctx.permissions.has(PERMISSIONS.PAYROLL_READ);
  const canManageCompensation = ctx.permissions.has(
    PERMISSIONS.EMPLOYEES_MANAGE_COMPENSATION,
  );
  const canReadBank = ctx.permissions.has(PERMISSIONS.EMPLOYEES_READ_BANK);
  const canManageBank = ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE_BANK);
  const canReadPayroll = ctx.permissions.has(PERMISSIONS.PAYROLL_READ);

  const [compensationResult, statutoryResult, bankResult, snapshotResult] =
    await Promise.all([
      canReadCompensation
        ? supabase
            .from("employee_compensation")
            .select("*")
            .eq("employee_id", id)
            .order("effective_from", { ascending: false })
        : Promise.resolve({ data: null as EmployeeCompensationRow[] | null }),
      canReadCompensation
        ? supabase
            .from("employee_statutory_details")
            .select("*")
            .eq("employee_id", id)
            .maybeSingle()
        : Promise.resolve({ data: null as EmployeeStatutoryDetailRow | null }),
      canReadBank
        ? supabase
            .from("employee_bank_accounts")
            .select("*")
            .eq("employee_id", id)
            .eq("is_archived", false)
            .order("is_primary", { ascending: false })
            .limit(1)
        : Promise.resolve({ data: null as EmployeeBankAccountRow[] | null }),
      canReadPayroll
        ? supabase
            .from("payroll_employee_snapshots")
            .select("*")
            .eq("employee_id", id)
            .order("created_at", { ascending: false })
            .limit(36)
        : Promise.resolve({ data: null as PayrollSnapshotRow[] | null }),
    ]);

  const compensation = compensationResult.data ?? [];
  const statutory = statutoryResult.data ?? null;
  const bankAccount = bankResult.data?.[0] ?? null;
  const snapshots = snapshotResult.data ?? [];

  const currentCompensation =
    compensation.find((row) => row.effective_to === null) ??
    compensation[0] ??
    null;

  // Approver names for the salary history; short id where the profile is
  // hidden from this caller.
  const approverIds = [
    ...new Set(
      compensation
        .map((row) => row.approved_by)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const approverNames = new Map<string, string>();
  if (approverIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", approverIds);
    for (const profile of profiles ?? []) {
      approverNames.set(profile.id, profile.full_name);
    }
  }

  // Runs and periods behind the payroll history rows.
  let runs: PayrollRunRow[] = [];
  let periods: PayrollPeriodRow[] = [];
  if (snapshots.length > 0) {
    const runIds = [...new Set(snapshots.map((s) => s.run_id))];
    const { data: runRows } = await supabase
      .from("payroll_runs")
      .select("*")
      .in("id", runIds);
    runs = runRows ?? [];
    const periodIds = [...new Set(runs.map((run) => run.period_id))];
    if (periodIds.length > 0) {
      const { data: periodRows } = await supabase
        .from("payroll_periods")
        .select("*")
        .in("id", periodIds);
      periods = periodRows ?? [];
    }
  }
  const runById = new Map(runs.map((run) => [run.id, run]));
  const periodById = new Map(periods.map((period) => [period.id, period]));

  const name = employeeDisplayName(employee);

  return (
    <div className="grid gap-6">
      {/* Compensation */}
      <Card>
        <CardHeader>
          <CardTitle>Compensation</CardTitle>
          <CardDescription>
            Salary is effective-dated: each change opens a new record and closes
            the previous one, so the history below is the complete picture.
          </CardDescription>
          {canReadCompensation && canManageCompensation ? (
            <CardAction>
              <ChangeSalaryDialog
                employeeId={employee.id}
                employeeName={name}
                currentCurrency={currentCompensation?.currency_code ?? null}
                currentEffectiveFrom={
                  currentCompensation
                    ? formatDate(currentCompensation.effective_from)
                    : null
                }
              />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-6">
          {!canReadCompensation ? (
            <Restricted message="Restricted — compensation requires the compensation permission." />
          ) : (
            <>
              {currentCompensation ? (
                <FactGrid>
                  <Fact label="Current salary">
                    <span className="text-base font-semibold tabular-nums">
                      {money(
                        currentCompensation.basic_salary,
                        currentCompensation.currency_code,
                      )}
                    </span>
                  </Fact>
                  <Fact label="Currency">
                    {currentCompensation.currency_code}
                  </Fact>
                  <Fact label="Pay frequency">
                    {humanise(currentCompensation.pay_frequency)}
                  </Fact>
                  <Fact label="Effective from">
                    {formatDate(currentCompensation.effective_from)}
                  </Fact>
                  <Fact label="Effective to">
                    {currentCompensation.effective_to
                      ? formatDate(currentCompensation.effective_to)
                      : "Open"}
                  </Fact>
                  <Fact label="Reason">
                    {currentCompensation.change_reason ?? "—"}
                  </Fact>
                </FactGrid>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No salary has been recorded for this employee yet.
                </p>
              )}

              <div>
                <h3 className="mb-2 text-sm font-medium">Salary history</h3>
                {compensation.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No salary records yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Effective</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead>Reason</TableHead>
                          <TableHead>Approved by</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {compensation.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(row.effective_from)} –{" "}
                              {row.effective_to
                                ? formatDate(row.effective_to)
                                : "current"}
                            </TableCell>
                            <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                              {money(row.basic_salary, row.currency_code)}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {row.change_reason ?? "—"}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {row.approved_by
                                ? (approverNames.get(row.approved_by) ??
                                  `${row.approved_by.slice(0, 8)}…`)
                                : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Bank details */}
        <Card>
          <CardHeader>
            <CardTitle>Bank details</CardTitle>
            <CardDescription>
              Where net pay is sent. Account numbers are shown masked and the
              full number never leaves the payroll bank file.
            </CardDescription>
            {canReadBank && canManageBank ? (
              <CardAction>
                <UpdateBankDetailsDialog
                  employeeId={employee.id}
                  employeeName={name}
                  current={
                    bankAccount
                      ? {
                          bank_name: bankAccount.bank_name,
                          branch_code: bankAccount.branch_code,
                          account_name: bankAccount.account_name,
                          account_type: bankAccount.account_type,
                          currency_code: bankAccount.currency_code,
                        }
                      : null
                  }
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {!canReadBank ? (
              <Restricted message="Restricted — requires the bank details permission (employees.read_bank)." />
            ) : bankAccount ? (
              <FactGrid>
                <Fact label="Bank">{bankAccount.bank_name}</Fact>
                <Fact label="Branch code">
                  {bankAccount.branch_code ?? "—"}
                </Fact>
                <Fact label="Account name">{bankAccount.account_name}</Fact>
                <Fact label="Account number">
                  <span className="font-mono">
                    {maskAccountNumber(bankAccount.account_number)}
                  </span>
                </Fact>
                <Fact label="Account type">
                  {humanise(bankAccount.account_type)}
                </Fact>
                <Fact label="Currency">{bankAccount.currency_code}</Fact>
                <Fact label="Verification">
                  {bankAccount.is_verified ? (
                    <Badge>Verified</Badge>
                  ) : (
                    <Badge variant="secondary">Not verified</Badge>
                  )}
                </Fact>
              </FactGrid>
            ) : (
              <p className="text-sm text-muted-foreground">
                No bank account on record. Payroll cannot pay this employee
                until one is captured.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Statutory */}
        <Card>
          <CardHeader>
            <CardTitle>Statutory details</CardTitle>
            <CardDescription>
              Tax and social security registrations used by the payroll
              calculation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!canReadCompensation ? (
              <Restricted message="Restricted — statutory details require the compensation permission." />
            ) : statutory ? (
              <FactGrid>
                <Fact label="Tax number">{statutory.tax_number ?? "—"}</Fact>
                <Fact label="Tax status">
                  {humanise(statutory.tax_status)}
                </Fact>
                <Fact label="Directive rate">
                  {statutory.tax_directive_rate != null
                    ? `${statutory.tax_directive_rate}%`
                    : "—"}
                </Fact>
                <Fact label="Social security number">
                  {statutory.social_security_number ?? "—"}
                </Fact>
                <Fact label="Pension number">
                  {statutory.pension_number ?? "—"}
                </Fact>
                <Fact label="Pension scheme">
                  {statutory.pension_scheme ?? "—"}
                </Fact>
                <Fact label="Medical aid number">
                  {statutory.medical_aid_number ?? "—"}
                </Fact>
                <Fact label="Medical aid scheme">
                  {statutory.medical_aid_scheme ?? "—"}
                </Fact>
                <Fact label="Union member">
                  {statutory.union_member
                    ? (statutory.union_name ?? "Yes")
                    : "No"}
                </Fact>
              </FactGrid>
            ) : (
              <p className="text-sm text-muted-foreground">
                No statutory details recorded for this employee.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Payroll history */}
      <Card>
        <CardHeader>
          <CardTitle>Payroll history</CardTitle>
          <CardDescription>
            What this employee was paid, taken from the frozen payroll
            snapshots.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!canReadPayroll ? (
            <Restricted message="Restricted — requires the payroll read permission (payroll.read)." />
          ) : snapshots.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This employee has not been included in a payroll run yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Run</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshots.map((snapshot) => {
                    const run = runById.get(snapshot.run_id) ?? null;
                    const period = run
                      ? (periodById.get(run.period_id) ?? null)
                      : null;
                    return (
                      <TableRow key={snapshot.id}>
                        <TableCell className="whitespace-nowrap">
                          <span className="font-medium">
                            {period?.name ?? period?.code ?? "—"}
                          </span>
                          {period ? (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {formatDate(period.period_start)} –{" "}
                              {formatDate(period.period_end)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {run?.reference ?? "—"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {money(snapshot.gross, snapshot.currency_code)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {money(
                            snapshot.total_deductions,
                            snapshot.currency_code,
                          )}
                        </TableCell>
                        <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                          {money(snapshot.net_pay, snapshot.currency_code)}
                        </TableCell>
                        <TableCell>
                          {run ? (
                            <Badge
                              variant={
                                RUN_STATUS_BADGES[run.status] ?? "secondary"
                              }
                            >
                              {humanise(run.status)}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
