import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";
import type { EmployeeLoanRow } from "@/lib/database/types";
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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  AdvanceDecideDialog,
  LoanReviewDialog,
  LoanScheduleDialog,
  NewLoanDialog,
  NewLoanTypeDialog,
  type DeductionOption,
  type EmployeeOption,
  type LoanTypeOption,
  type RepaymentRow,
  type ScheduleRow,
} from "./loan-forms";

export const metadata: Metadata = { title: "Loans and advances" };

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "active", label: "Active" },
  { key: "settled", label: "Settled" },
  { key: "all", label: "All" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

// Display helpers ------------------------------------------------------------

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const plainNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** Currency in en-GB; falls back to a plain amount for unknown codes. */
function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${plainNumber.format(value)}`;
  }
}

function loanStatusVariant(
  status: string,
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "active") return "default";
  if (status === "settled") return "secondary";
  if (status === "rejected" || status === "written_off") return "destructive";
  return "outline";
}

function advanceStatusVariant(
  status: string,
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "approved") return "default";
  if (status === "recovered") return "secondary";
  if (status === "rejected") return "destructive";
  return "outline";
}

// Page -----------------------------------------------------------------------

export default async function PayrollLoansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.LOANS_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Loans and advances"
          description="Employee loans, repayment schedules, and salary advances."
        />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.LOANS_MANAGE);
  const tab: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : "pending";

  const supabase = await getServerSupabase();
  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;

  const [
    { data: loans },
    { data: loanTypes },
    { data: advances },
    { data: deductionTypes },
    { data: activeEmployees },
  ] = await Promise.all([
    supabase
      .from("employee_loans")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("loan_types")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("code"),
    supabase
      .from("salary_advance_requests")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("deduction_types").select("id, code, name, is_archived").or(scopeFilter).order("code"),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("first_name")
      .limit(500),
  ]);

  const loanRows = loans ?? [];
  const loanTypeRows = loanTypes ?? [];
  const advanceRows = advances ?? [];

  const namedEmployeeIds = [
    ...new Set([
      ...loanRows.map((loan) => loan.employee_id),
      ...advanceRows.map((advance) => advance.employee_id),
    ]),
  ];
  const activeLoanIds = loanRows
    .filter((loan) => loan.status === "active")
    .map((loan) => loan.id);

  const [{ data: loanEmployees }, { data: schedules }, { data: repayments }] =
    await Promise.all([
      namedEmployeeIds.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name")
            .in("id", namedEmployeeIds)
        : Promise.resolve({
            data: [] as {
              id: string;
              first_name: string;
              surname: string;
              preferred_name: string | null;
            }[],
          }),
      activeLoanIds.length > 0
        ? supabase
            .from("loan_repayment_schedules")
            .select("*")
            .in("loan_id", activeLoanIds)
            .order("instalment_no")
        : Promise.resolve({ data: [] }),
      activeLoanIds.length > 0
        ? supabase
            .from("loan_repayments")
            .select("*")
            .in("loan_id", activeLoanIds)
            .order("paid_on", { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

  const employeeNameById = new Map(
    [...(activeEmployees ?? []), ...(loanEmployees ?? [])].map((employee) => [
      employee.id,
      employeeDisplayName(employee),
    ]),
  );
  const loanTypeNameById = new Map(
    loanTypeRows.map((type) => [type.id, `${type.code} — ${type.name}`]),
  );

  const scheduleByLoan = new Map<string, ScheduleRow[]>();
  for (const row of schedules ?? []) {
    const list = scheduleByLoan.get(row.loan_id) ?? [];
    list.push({
      id: row.id,
      instalment_no: row.instalment_no,
      due_date: row.due_date,
      principal_due: Number(row.principal_due),
      interest_due: Number(row.interest_due),
      total_due: Number(row.total_due),
      status: row.status,
    });
    scheduleByLoan.set(row.loan_id, list);
  }

  const repaymentsByLoan = new Map<string, RepaymentRow[]>();
  for (const row of repayments ?? []) {
    const list = repaymentsByLoan.get(row.loan_id) ?? [];
    list.push({
      id: row.id,
      paid_on: row.paid_on,
      amount: Number(row.amount),
      balance_after: Number(row.balance_after),
      source: row.source,
    });
    repaymentsByLoan.set(row.loan_id, list);
  }

  const countByTab: Record<TabKey, number> = {
    pending: loanRows.filter((loan) => loan.status === "pending").length,
    active: loanRows.filter((loan) => loan.status === "active").length,
    settled: loanRows.filter((loan) => loan.status === "settled").length,
    all: loanRows.length,
  };

  const visibleLoans: EmployeeLoanRow[] =
    tab === "all" ? loanRows : loanRows.filter((loan) => loan.status === tab);

  const employeeOptions: EmployeeOption[] = (activeEmployees ?? []).map(
    (employee) => ({ id: employee.id, name: employeeDisplayName(employee) }),
  );
  const loanTypeOptions: LoanTypeOption[] = loanTypeRows
    .filter((type) => !type.is_archived)
    .map((type) => ({
      id: type.id,
      code: type.code,
      name: type.name,
      interest_method: type.interest_method,
      interest_rate_percent: Number(type.interest_rate_percent),
      max_amount: type.max_amount === null ? null : Number(type.max_amount),
      max_term_months: type.max_term_months,
      max_percent_of_net: Number(type.max_percent_of_net),
      currency_code: activeCompany.default_currency_code ?? "USD",
    }));
  const deductionOptions: DeductionOption[] = (deductionTypes ?? [])
    .filter((type) => !type.is_archived)
    .map((type) => ({ id: type.id, label: `${type.code} — ${type.name}` }));

  const pendingAdvances = advanceRows.filter(
    (advance) => advance.status === "pending",
  );

  const emptyDescription: Record<TabKey, string> = {
    pending: "No loans are waiting for a decision.",
    active: "No loans are being repaid at the moment.",
    settled: "No loans have been settled yet.",
    all: "No loans have been raised for this company.",
  };

  return (
    <div>
      <PageHeader
        title="Loans and advances"
        description={`Employee loans, repayment schedules, and salary advances for ${activeCompany.name}.`}
      >
        {canManage ? (
          <NewLoanDialog employees={employeeOptions} loanTypes={loanTypeOptions} />
        ) : null}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/payroll/loans${t.key === "pending" ? "" : `?tab=${t.key}`}`}
            className={
              tab === t.key
                ? "flex items-center gap-1.5 font-medium"
                : "flex items-center gap-1.5 text-muted-foreground hover:underline"
            }
          >
            {t.label}
            <Badge variant={tab === t.key ? "default" : "secondary"}>
              {countByTab[t.key]}
            </Badge>
          </Link>
        ))}
      </div>

      <div className="grid gap-6">
        <section>
          {visibleLoans.length === 0 ? (
            <EmptyState title="No loans" description={emptyDescription[tab]} />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Principal</TableHead>
                    <TableHead className="text-right">Total repayable</TableHead>
                    <TableHead className="text-right">Instalment</TableHead>
                    <TableHead className="text-right">Term</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Start date</TableHead>
                    <TableHead className="w-28 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleLoans.map((loan) => {
                    const employeeName =
                      employeeNameById.get(loan.employee_id) ?? "Unknown employee";
                    const typeName =
                      loanTypeNameById.get(loan.loan_type_id) ?? "Unknown type";
                    return (
                      <TableRow key={loan.id}>
                        <TableCell className="font-medium">{employeeName}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {loan.reference}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {typeName}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {formatMoney(Number(loan.principal), loan.currency_code)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {formatMoney(
                            Number(loan.total_repayable),
                            loan.currency_code,
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {formatMoney(
                            Number(loan.instalment_amount),
                            loan.currency_code,
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {loan.term_months} mo
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {formatMoney(Number(loan.balance), loan.currency_code)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={loanStatusVariant(loan.status)}>
                            {capitalise(humanise(loan.status))}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(loan.start_date)}
                        </TableCell>
                        <TableCell className="text-right">
                          {loan.status === "pending" && canManage ? (
                            <LoanReviewDialog
                              loan={{
                                id: loan.id,
                                reference: loan.reference,
                                employeeName,
                                typeName,
                                principal: Number(loan.principal),
                                totalRepayable: Number(loan.total_repayable),
                                instalment: Number(loan.instalment_amount),
                                termMonths: loan.term_months,
                                currency: loan.currency_code,
                                startDate: loan.start_date,
                                interestMethod: loan.interest_method,
                                interestRate: Number(loan.interest_rate_percent),
                                purpose: loan.purpose,
                              }}
                            />
                          ) : loan.status === "active" ? (
                            <LoanScheduleDialog
                              loan={{
                                id: loan.id,
                                reference: loan.reference,
                                employeeName,
                                currency: loan.currency_code,
                              }}
                              schedule={scheduleByLoan.get(loan.id) ?? []}
                              repayments={repaymentsByLoan.get(loan.id) ?? []}
                            />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {/* Salary advances */}
        <Card>
          <CardHeader>
            <CardTitle>Salary advances</CardTitle>
            <CardDescription>
              Advances against pay not yet earned. Approved advances are
              recovered by the payroll run for the period they are booked to.
            </CardDescription>
            {pendingAdvances.length > 0 ? (
              <CardAction>
                <Badge variant="outline">{pendingAdvances.length} pending</Badge>
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {advanceRows.length === 0 ? (
              <EmptyState
                title="No salary advances"
                description="Advance requests raised by employees or by HR appear here for a decision."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Decided</TableHead>
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {advanceRows.map((advance) => {
                      const employeeName =
                        employeeNameById.get(advance.employee_id) ??
                        "Unknown employee";
                      return (
                        <TableRow key={advance.id}>
                          <TableCell className="font-medium">
                            {employeeName}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            {formatMoney(
                              Number(advance.amount),
                              advance.currency_code,
                            )}
                          </TableCell>
                          <TableCell className="max-w-64 truncate text-muted-foreground">
                            {advance.reason}
                          </TableCell>
                          <TableCell>
                            <Badge variant={advanceStatusVariant(advance.status)}>
                              {capitalise(humanise(advance.status))}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {advance.decided_at
                              ? formatDateTime(advance.decided_at)
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            {advance.status === "pending" && canManage ? (
                              <AdvanceDecideDialog
                                advance={{
                                  id: advance.id,
                                  employeeName,
                                  amount: Number(advance.amount),
                                  currency: advance.currency_code,
                                  reason: advance.reason,
                                }}
                              />
                            ) : (
                              <span className="text-muted-foreground">—</span>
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

        {/* Loan types */}
        <Card>
          <CardHeader>
            <CardTitle>Loan types</CardTitle>
            <CardDescription>
              The interest method, limits, and affordability cap applied to every
              loan raised under each type.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <NewLoanTypeDialog
                  companyId={activeCompany.id}
                  deductionTypes={deductionOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {loanTypeRows.length === 0 ? (
              <EmptyState
                title="No loan types"
                description="Add a loan type before raising loans; it carries the interest method and the limits every loan is checked against."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Interest</TableHead>
                      <TableHead className="text-right">Maximum amount</TableHead>
                      <TableHead className="text-right">Maximum term</TableHead>
                      <TableHead className="text-right">Max % of net</TableHead>
                      <TableHead>Guarantor</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loanTypeRows.map((type) => (
                      <TableRow key={type.id}>
                        <TableCell className="font-mono text-xs">
                          {type.code}
                        </TableCell>
                        <TableCell className="font-medium">{type.name}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {type.interest_method === "none"
                            ? "Interest free"
                            : `${capitalise(humanise(type.interest_method))} · ${Number(
                                type.interest_rate_percent,
                              )}%`}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {type.max_amount === null
                            ? "No cap"
                            : formatMoney(
                                Number(type.max_amount),
                                activeCompany.default_currency_code ?? "USD",
                              )}
                        </TableCell>
                        <TableCell className="text-right">
                          {type.max_term_months === null
                            ? "No cap"
                            : `${type.max_term_months} mo`}
                        </TableCell>
                        <TableCell className="text-right">
                          {Number(type.max_percent_of_net)}%
                        </TableCell>
                        <TableCell>
                          {type.requires_guarantor ? "Required" : "—"}
                        </TableCell>
                        <TableCell>
                          {type.is_archived ? (
                            <Badge variant="outline">Archived</Badge>
                          ) : (
                            <Badge variant="secondary">Active</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
