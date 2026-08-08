import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import type {
  PayrollDeductionRow,
  PayrollEarningRow,
  PayrollEmployerContributionRow,
  PayrollPeriodRow,
  PayrollSnapshotRow,
} from "@/lib/database/types";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { PayslipDialog, type PayslipView } from "./payslip-dialog";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  maskAccountNumber,
} from "./payslip-format";

export const metadata: Metadata = { title: "My payslips" };

const DESCRIPTION =
  "Payslips your employer has published, and the pay details held on your record.";

export default async function MyPayslipsPage() {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My payslips" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account."
        />
      </div>
    );
  }

  const [
    { data: employee },
    { data: payslips },
    { data: compensationRows },
    { data: bankAccount },
    { data: payrollAssignment },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, company_id, employee_number, first_name, surname, preferred_name")
      .eq("id", employeeId)
      .maybeSingle(),
    supabase
      .from("payslips")
      .select("*")
      .eq("employee_id", employeeId)
      .eq("published", true)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("employee_compensation")
      .select("*")
      .eq("employee_id", employeeId)
      .order("effective_from", { ascending: false })
      .limit(1),
    supabase
      .from("employee_bank_accounts")
      .select("*")
      .eq("employee_id", employeeId)
      .eq("is_archived", false)
      .eq("is_primary", true)
      .maybeSingle(),
    supabase
      .from("employee_payroll_assignments")
      .select("payroll_group_id")
      .eq("employee_id", employeeId)
      .is("effective_to", null)
      .maybeSingle(),
  ]);

  if (!employee) {
    return (
      <div>
        <PageHeader title="My payslips" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account."
        />
      </div>
    );
  }

  const slips = payslips ?? [];
  const snapshotIds = [...new Set(slips.map((p) => p.snapshot_id))];
  const periodCodes = [...new Set(slips.map((p) => p.period_code))];

  // Result lines are readable to the employee only through a published
  // payslip — RLS does the filtering, these reads simply follow the payslips.
  let snapshots: PayrollSnapshotRow[] = [];
  let earnings: PayrollEarningRow[] = [];
  let deductions: PayrollDeductionRow[] = [];
  let contributions: PayrollEmployerContributionRow[] = [];
  let periods: PayrollPeriodRow[] = [];

  if (snapshotIds.length > 0) {
    // Periods are matched on the employee's own payroll group so a shared
    // period code across groups cannot pull in the wrong payment date.
    let periodQuery = supabase
      .from("payroll_periods")
      .select("*")
      .eq("company_id", employee.company_id)
      .in("code", periodCodes);
    if (payrollAssignment?.payroll_group_id) {
      periodQuery = periodQuery.eq(
        "payroll_group_id",
        payrollAssignment.payroll_group_id,
      );
    }

    const [
      snapshotResult,
      earningResult,
      deductionResult,
      contributionResult,
      periodResult,
    ] = await Promise.all([
      supabase.from("payroll_employee_snapshots").select("*").in("id", snapshotIds),
      supabase
        .from("payroll_earnings")
        .select("*")
        .in("snapshot_id", snapshotIds)
        .order("code"),
      supabase
        .from("payroll_deductions")
        .select("*")
        .in("snapshot_id", snapshotIds)
        .order("code"),
      supabase
        .from("payroll_employer_contributions")
        .select("*")
        .in("snapshot_id", snapshotIds)
        .order("code"),
      periodQuery,
    ]);

    snapshots = snapshotResult.data ?? [];
    earnings = earningResult.data ?? [];
    deductions = deductionResult.data ?? [];
    contributions = contributionResult.data ?? [];
    periods = periodResult.data ?? [];
  }

  const snapshotById = new Map(snapshots.map((s) => [s.id, s]));
  const periodByCode = new Map(periods.map((p) => [p.code, p]));
  // Archived employers are absent from the access context, so fall back to a
  // direct read before printing a payslip with no employer name on it.
  let companyName =
    ctx.companies.find((c) => c.id === employee.company_id)?.name ?? "";
  if (!companyName) {
    const { data: company } = await supabase
      .from("companies")
      .select("name")
      .eq("id", employee.company_id)
      .maybeSingle();
    companyName = company?.name ?? "—";
  }
  const employeeName = employeeDisplayName(employee);

  /** Deduction and contribution lines carry no quantity or rate. */
  const flatLines = (
    rows: (PayrollDeductionRow | PayrollEmployerContributionRow)[],
    snapshotId: string,
  ) =>
    rows
      .filter((row) => row.snapshot_id === snapshotId)
      .map((row) => ({
        id: row.id,
        code: row.code,
        description: row.description,
        quantity: null,
        rate: null,
        amount: row.amount,
      }));

  const views: PayslipView[] = slips.flatMap((slip) => {
    const snapshot = snapshotById.get(slip.snapshot_id);
    if (!snapshot) return [];
    const period = periodByCode.get(slip.period_code) ?? null;

    return [
      {
        id: slip.id,
        payslipNumber: slip.payslip_number,
        periodCode: slip.period_code,
        periodName: period?.name ?? null,
        periodStart: period?.period_start ?? null,
        periodEnd: period?.period_end ?? null,
        paymentDate: period?.payment_date ?? null,
        publishedAt: slip.published_at,
        currency: snapshot.currency_code,
        companyName,
        employeeName: snapshot.full_name,
        employeeNumber: snapshot.employee_number,
        jobTitle: snapshot.job_title,
        bankName: snapshot.bank_name,
        bankAccountMasked: snapshot.bank_account_masked,
        gross: snapshot.gross,
        taxableGross: snapshot.taxable_gross,
        totalDeductions: snapshot.total_deductions,
        netPay: snapshot.net_pay,
        ytdGross: snapshot.ytd_gross,
        ytdTaxable: snapshot.ytd_taxable,
        ytdNet: snapshot.ytd_net,
        earnings: earnings
          .filter((row) => row.snapshot_id === snapshot.id)
          .map((row) => ({
            id: row.id,
            code: row.code,
            description: row.description,
            quantity: row.quantity,
            rate: row.rate,
            amount: row.amount,
          })),
        deductions: flatLines(deductions, snapshot.id),
        employerContributions: flatLines(contributions, snapshot.id),
      },
    ];
  });

  const compensation = compensationRows?.[0] ?? null;

  return (
    <div className="grid gap-6">
      <PageHeader title="My payslips" description={DESCRIPTION} />

      <Card>
        <CardHeader>
          <CardTitle>My pay details</CardTitle>
          <CardDescription>
            The salary and bank account payroll holds for you. Changes are
            requested through HR — they are never edited here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground uppercase">
                Basic salary
              </dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {compensation
                  ? formatMoney(
                      compensation.basic_salary,
                      compensation.currency_code,
                    )
                  : "Not recorded"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground uppercase">
                Effective from
              </dt>
              <dd className="mt-0.5 text-sm">
                {compensation ? formatDate(compensation.effective_from) : "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground uppercase">
                Bank account
              </dt>
              <dd className="mt-0.5 text-sm">
                {bankAccount ? (
                  <span className="font-mono">
                    {maskAccountNumber(bankAccount.account_number)}
                  </span>
                ) : (
                  "Not recorded"
                )}
              </dd>
              {bankAccount ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {bankAccount.bank_name}
                  {bankAccount.is_verified ? " · verified" : " · not verified"}
                </p>
              ) : null}
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground uppercase">
                Employee number
              </dt>
              <dd className="mt-0.5 font-mono text-sm">
                {employee.employee_number ?? "—"}
              </dd>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {employeeName}
              </p>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Published payslips</CardTitle>
          <CardDescription>
            Most recent first. Open a payslip to see the full breakdown, print
            it, or save it as a PDF.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              {
                key: "period",
                header: "Period",
                hideLabelInCard: true,
                cell: (view) => (
                  <span className="whitespace-nowrap">
                    <span className="font-medium">
                      {view.periodName ?? view.periodCode}
                    </span>
                    {view.periodName ? (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {view.periodCode}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: "number",
                header: "Payslip number",
                cell: (view) => (
                  <span className="font-mono text-xs">{view.payslipNumber}</span>
                ),
              },
              {
                key: "published",
                header: "Published",
                hideOnMobile: true,
                cell: (view) => (
                  <span className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(view.publishedAt)}
                  </span>
                ),
              },
              {
                key: "net_pay",
                header: "Net pay",
                align: "right",
                cell: (view) => (
                  <span className="font-medium whitespace-nowrap tabular-nums">
                    {formatMoney(view.netPay, view.currency)}
                  </span>
                ),
              },
              {
                key: "open",
                header: "",
                align: "right",
                hideLabelInCard: true,
                cell: (view) => <PayslipDialog payslip={view} />,
              },
            ]}
            rows={views}
            rowKey={(view) => view.id}
            params={{
              page: 1,
              pageSize: Math.max(views.length, 1),
              query: "",
              sort: null,
              direction: "asc",
            }}
            searchParams={undefined}
            pathname="/my/payslips"
            total={views.length}
            caption="Your published payslips"
            emptyTitle="Nothing to show yet"
            emptyDescription="No payslips have been published yet."
          />
        </CardContent>
      </Card>

      {views.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          <Badge variant="outline">Note</Badge>{" "}
          Only published payslips appear here. A payslip stays available for as
          long as your record is kept.
        </p>
      ) : null}
    </div>
  );
}
