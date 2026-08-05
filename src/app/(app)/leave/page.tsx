import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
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
import { RequestLeaveDialog, type LeaveTypeOption } from "./request-leave-dialog";
import { LeaveLedgerDialog, type LedgerRowView } from "./leave-ledger-dialog";
import { LeaveRequestRowActions } from "./request-actions";
import {
  formatDate,
  formatDays,
  LEAVE_STATUS_LABELS,
  humanise,
} from "./leave-format";

export const metadata: Metadata = { title: "My leave" };

function BalanceRow({
  label,
  value,
  negative,
}: {
  label: string;
  value: number;
  negative?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">
        {formatDays(negative && value > 0 ? -value : value)}
      </dd>
    </div>
  );
}

export default async function MyLeavePage() {
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader
          title="My leave"
          description="Balances, requests, and your leave history."
        />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account. Contact HR."
        />
      </div>
    );
  }

  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id, gender")
    .eq("id", employeeId)
    .maybeSingle();
  if (!employee) {
    return (
      <div>
        <PageHeader title="My leave" />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account. Contact HR."
        />
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const [
    { data: leaveTypes },
    { data: projections },
    { data: toilHours },
    { data: requests },
    { data: ledger },
  ] = await Promise.all([
    supabase
      .from("leave_types")
      .select(
        "id, code, name, is_paid, balance_source, gender_restriction, sort_order",
      )
      .eq("is_archived", false)
      .or(`company_id.is.null,company_id.eq.${employee.company_id}`)
      .order("sort_order")
      .order("name"),
    supabase
      .from("leave_balance_projections")
      .select(
        "leave_type_id, opening, carried_forward, accrued, adjustments, pending, taken, available, leave_years!inner(label, start_date, end_date)",
      )
      .eq("employee_id", employeeId)
      .lte("leave_years.start_date", today)
      .gte("leave_years.end_date", today),
    supabase.rpc("toil_balance", { p_employee: employeeId }),
    supabase
      .from("leave_requests")
      .select(
        "id, leave_type_id, start_date, end_date, start_half, end_half, hours, unit, total_chargeable, status, decision_note, submitted_at, leave_types(name)",
      )
      .eq("employee_id", employeeId)
      .order("submitted_at", { ascending: false })
      .limit(50),
    supabase
      .from("leave_ledger")
      .select("id, leave_type_id, txn_type, amount, effective_date, reason, created_at")
      .eq("employee_id", employeeId)
      .order("effective_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  const types = leaveTypes ?? [];
  const ledgerTypes = types.filter((t) => t.balance_source === "ledger");
  const projectionByType = new Map(
    (projections ?? []).map((p) => [p.leave_type_id, p]),
  );
  const ledgerByType = new Map<string, LedgerRowView[]>();
  for (const row of ledger ?? []) {
    const list = ledgerByType.get(row.leave_type_id) ?? [];
    list.push({
      id: row.id,
      txnType: row.txn_type,
      amount: Number(row.amount),
      effectiveDate: row.effective_date,
      reason: row.reason,
    });
    ledgerByType.set(row.leave_type_id, list);
  }

  // Requestable types: gender-restricted types are hidden when they cannot
  // apply to this employee (the submit RPC re-checks either way).
  const requestTypes: LeaveTypeOption[] = types
    .filter(
      (t) =>
        !t.gender_restriction || t.gender_restriction === employee.gender,
    )
    .map((t) => ({ id: t.id, code: t.code, name: t.name }));

  // Simple forward-look label: full calendar months left this year in which
  // monthly accrual types keep accruing.
  const monthsRemaining = 11 - new Date().getMonth();
  const yearLabel = (projections ?? [])[0]?.leave_years?.label ?? null;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="My leave"
        description={
          yearLabel
            ? `Balances for leave year ${yearLabel}, your requests, and history.`
            : "Balances, requests, and your leave history."
        }
      >
        <Button asChild variant="outline">
          <Link href="/leave/calendar">
            <CalendarDays className="size-4" aria-hidden />
            Calendar
          </Link>
        </Button>
        <RequestLeaveDialog employeeId={employee.id} leaveTypes={requestTypes} />
      </PageHeader>

      {/* Balance cards */}
      {ledgerTypes.length === 0 ? (
        <EmptyState
          title="No leave types configured"
          description="No leave types are set up for your company yet. Contact HR."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ledgerTypes.map((t) => {
            const p = projectionByType.get(t.id);
            const pending = Number(p?.pending ?? 0);
            const available = Number(p?.available ?? 0);
            return (
              <Card key={t.id}>
                <CardHeader>
                  <CardTitle>{t.name}</CardTitle>
                  <CardDescription>
                    {t.is_paid ? "Paid leave" : "Unpaid leave"} · in days
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3">
                  <dl className="grid gap-1.5 text-sm">
                    <BalanceRow label="Opening" value={Number(p?.opening ?? 0)} />
                    <BalanceRow
                      label="Carried forward"
                      value={Number(p?.carried_forward ?? 0)}
                    />
                    <BalanceRow label="Accrued" value={Number(p?.accrued ?? 0)} />
                    <BalanceRow
                      label="Adjustments"
                      value={Number(p?.adjustments ?? 0)}
                    />
                    <BalanceRow label="Pending" value={pending} negative />
                    <BalanceRow label="Taken" value={Number(p?.taken ?? 0)} />
                    <div className="flex items-baseline justify-between gap-2 border-t pt-2">
                      <dt className="font-semibold">Available</dt>
                      <dd className="text-base font-semibold tabular-nums">
                        {formatDays(available)}
                      </dd>
                    </div>
                  </dl>
                  {monthsRemaining > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      ≈ {monthsRemaining} more accruing month
                      {monthsRemaining === 1 ? "" : "s"} this year for monthly
                      accrual types.
                    </p>
                  ) : null}
                  <div>
                    <LeaveLedgerDialog
                      typeName={t.name}
                      rows={ledgerByType.get(t.id) ?? []}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {/* TOIL */}
          <Card>
            <CardHeader>
              <CardTitle>Time off in lieu</CardTitle>
              <CardDescription>Earned from approved overtime · in hours</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-1">
              <p className="text-3xl font-semibold tabular-nums">
                {formatDays(Number(toilHours ?? 0))}
              </p>
              <p className="text-sm text-muted-foreground">
                hours available to take as TOIL leave.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* My requests */}
      <Card>
        <CardHeader>
          <CardTitle>My requests</CardTitle>
          <CardDescription>
            Your leave requests, newest first. Returned requests should be
            corrected and resubmitted as a new request.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(requests ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No leave requests yet. Use “Request leave” to submit your first
              one.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Decision note</TableHead>
                    <TableHead className="w-px" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(requests ?? []).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">
                        {r.leave_types?.name ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(r.start_date)}
                        {r.end_date !== r.start_date
                          ? ` – ${formatDate(r.end_date)}`
                          : ""}
                        {r.start_half === "pm" ? (
                          <Badge variant="outline" className="ml-1.5">
                            Starts PM
                          </Badge>
                        ) : null}
                        {r.end_half === "am" ? (
                          <Badge variant="outline" className="ml-1.5">
                            Ends AM
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {r.unit === "hours" && r.hours !== null
                          ? `${formatDays(Number(r.hours))} h`
                          : `${formatDays(Number(r.total_chargeable))} d`}
                      </TableCell>
                      <TableCell>
                        {/* Domain wording is kept — "Returned for correction"
                            says more than "Returned" — while the tone, icon
                            and colour now come from the shared mapping. */}
                        <StatusBadge
                          status={r.status}
                          label={LEAVE_STATUS_LABELS[r.status] ?? humanise(r.status)}
                        />
                        {r.status === "returned" ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Cancel this one, then submit a corrected request.
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground">
                        {r.decision_note ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <LeaveRequestRowActions
                          requestId={r.id}
                          status={r.status}
                        />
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
  );
}
