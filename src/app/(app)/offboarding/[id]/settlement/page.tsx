import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import {
  PAYMENT_COMPONENTS,
  RECOVERY_COMPONENTS,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  isOpenItem,
  plural,
  settlementStatusStyle,
} from "@/domains/offboarding/format";
import { ApproveSettlementDialog } from "../case-actions";
import { SettlementWorksheet, type WorksheetValues } from "./settlement-form";

export const metadata: Metadata = { title: "Final settlement" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function FinalSettlementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The case row is the boundary, as on the case page: the person leaving is
  // entitled to see what they are being paid, and row-level security decides.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: record } = await supabase
    .from("offboarding_cases")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!record) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.OFFBOARDING_MANAGE);
  const canApprove = ctx.permissions.has(PERMISSIONS.OFFBOARDING_APPROVE);

  const [{ data: settlement }, { data: items }, { data: employee }, { data: company }] =
    await Promise.all([
      supabase
        .from("final_settlements")
        .select("*")
        .eq("offboarding_id", record.id)
        .maybeSingle(),
      supabase
        .from("clearance_items")
        .select("id, item, area, status, is_mandatory, source")
        .eq("offboarding_id", record.id),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .eq("id", record.employee_id)
        .maybeSingle(),
      supabase
        .from("companies")
        .select("id, default_currency_code")
        .eq("id", record.company_id)
        .maybeSingle(),
    ]);

  const itemRows = items ?? [];
  const mandatoryOpen = itemRows.filter(
    (item) => item.is_mandatory && isOpenItem(item.status),
  );
  const employeeName = employee ? employeeDisplayName(employee) : "This employee";
  const frozen =
    settlement !== null &&
    (settlement.status === "approved" || settlement.status === "paid");
  const currency = settlement?.currency_code ?? company?.default_currency_code ?? "";
  const closed = record.status === "completed" || record.status === "cancelled";
  const editable = canManage && !frozen && !closed;

  const values: WorksheetValues | null = settlement
    ? {
        currency_code: settlement.currency_code,
        outstanding_salary: Number(settlement.outstanding_salary),
        leave_days_paid: Number(settlement.leave_days_paid),
        leave_payment: Number(settlement.leave_payment),
        notice_payment: Number(settlement.notice_payment),
        severance_payment: Number(settlement.severance_payment),
        other_payments: Number(settlement.other_payments),
        other_payments_note: settlement.other_payments_note,
        loan_recovery: Number(settlement.loan_recovery),
        advance_recovery: Number(settlement.advance_recovery),
        asset_recovery: Number(settlement.asset_recovery),
        other_deductions: Number(settlement.other_deductions),
        other_deductions_note: settlement.other_deductions_note,
        calculation_note: settlement.calculation_note,
      }
    : null;

  const status = settlement ? settlementStatusStyle(settlement.status) : null;

  return (
    <div>
      <PageHeader
        title="Final settlement"
        description={`${employeeName} · last working day ${formatDate(
          record.last_working_day,
        )} · terminates ${formatDate(record.termination_date)}`}
      >
        <Button asChild variant="ghost">
          <Link href={`/offboarding/${record.id}`}>← Back to the case</Link>
        </Button>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {status ? (
          <Badge variant={status.variant} className={status.className}>
            {status.label}
          </Badge>
        ) : (
          <Badge variant="outline">Not calculated</Badge>
        )}
        {currency ? <Badge variant="outline">{currency}</Badge> : null}
        {settlement?.calculated_at ? (
          <span className="text-sm text-muted-foreground">
            Calculated {formatDateTime(settlement.calculated_at)}
          </span>
        ) : null}
      </div>

      <div className="grid gap-6">
        {mandatoryOpen.length > 0 ? (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle>Clearance still open</CardTitle>
              <CardDescription>
                {plural(mandatoryOpen.length, "mandatory clearance item")} has
                to be cleared, or waived with a reason, before the database will
                allow this settlement to be approved. It refuses with the count,
                so nothing here is a surprise.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y rounded-lg border">
                {mandatoryOpen.map((item) => (
                  <li key={item.id} className="px-3 py-2 text-sm">
                    {item.item}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>
              {editable ? "The worksheet" : "What was settled"}
            </CardTitle>
            <CardDescription>
              Every component is entered on its own line, because a single
              final-pay figure is impossible for the person receiving it to
              check. The gross, the deductions and the net are derived by the
              database from those components.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {editable ? (
              <SettlementWorksheet
                caseId={record.id}
                values={values}
                savedTotals={
                  settlement
                    ? {
                        gross_payable: Number(settlement.gross_payable),
                        total_deductions: Number(settlement.total_deductions),
                        net_payable: Number(settlement.net_payable),
                      }
                    : null
                }
                defaultCurrency={company?.default_currency_code ?? "KES"}
                mandatoryOpen={mandatoryOpen.length}
              />
            ) : !settlement ? (
              <p className="text-sm text-muted-foreground">
                No settlement has been calculated for this case yet
                {canManage
                  ? closed
                    ? ", and this case is closed."
                    : "."
                  : ". Calculating it needs the offboarding management permission."}
              </p>
            ) : (
              <div className="grid gap-4">
                {frozen ? (
                  <div className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm">
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      This settlement was approved
                      {settlement.approved_at
                        ? ` on ${formatDateTime(settlement.approved_at)}`
                        : ""}
                      . Every component and every total is frozen — the database
                      refuses any change to them, so there is no edit control
                      here. A correction is recorded separately.
                    </span>
                  </div>
                ) : null}

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-md border">
                    <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                      Payments
                    </p>
                    <ul className="divide-y">
                      {PAYMENT_COMPONENTS.map((component) => (
                        <li
                          key={component.field}
                          className="flex items-baseline justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span>
                            {component.label}
                            {component.field === "leave_payment" ? (
                              <span className="block text-xs text-muted-foreground">
                                {formatQuantity(settlement.leave_days_paid)}{" "}
                                day(s) paid
                              </span>
                            ) : null}
                            {"noteField" in component &&
                            settlement.other_payments_note ? (
                              <span className="block text-xs text-muted-foreground">
                                {settlement.other_payments_note}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {formatMoney(settlement[component.field], currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-md border">
                    <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                      Recoveries
                    </p>
                    <ul className="divide-y">
                      {RECOVERY_COMPONENTS.map((component) => (
                        <li
                          key={component.field}
                          className="flex items-baseline justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span>
                            {component.label}
                            {"noteField" in component &&
                            settlement.other_deductions_note ? (
                              <span className="block text-xs text-muted-foreground">
                                {settlement.other_deductions_note}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {formatMoney(settlement[component.field], currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <dl className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      Gross payable
                    </dt>
                    <dd className="mt-0.5 text-base tabular-nums">
                      {formatMoney(settlement.gross_payable, currency)}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      Total deductions
                    </dt>
                    <dd className="mt-0.5 text-base tabular-nums">
                      {formatMoney(settlement.total_deductions, currency)}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      Net payable
                    </dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                      {formatMoney(settlement.net_payable, currency)}
                    </dd>
                  </div>
                </dl>

                <p className="text-xs text-muted-foreground">
                  These three are derived by the database from the components
                  above, not calculated on this page.
                </p>

                {settlement.calculation_note ? (
                  <div className="rounded-md border p-3">
                    <p className="text-xs text-muted-foreground">
                      Calculation note
                    </p>
                    <p className="mt-1 text-sm whitespace-pre-line">
                      {settlement.calculation_note}
                    </p>
                  </div>
                ) : null}

                {settlement.paid_on ? (
                  <p className="text-sm text-muted-foreground">
                    Paid {formatDate(settlement.paid_on)}
                    {settlement.payment_reference
                      ? ` · reference ${settlement.payment_reference}`
                      : ""}
                    .
                  </p>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>

        {settlement && canApprove && settlement.status === "calculated" ? (
          <Card>
            <CardHeader>
              <CardTitle>Approve the final payment</CardTitle>
              <CardDescription>
                Approving freezes every component and every total. It is
                refused, by name and by count, while a mandatory clearance item
                is still open.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ApproveSettlementDialog
                settlementId={settlement.id}
                netLabel={formatMoney(settlement.net_payable, currency)}
                mandatoryOpen={mandatoryOpen.length}
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
