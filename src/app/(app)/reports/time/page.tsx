import type { Metadata } from "next";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import type { Database } from "@/lib/database/types";
import { employeeDisplayName } from "@/domains/employees/queries";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  ExportReportButton,
  type TimeReportKey,
} from "./export-report-button";

export const metadata: Metadata = { title: "Time reports" };

type Supabase = SupabaseClient<Database>;

const ROW_CAP = 500;
const LEDGER_CAP = 200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const REPORTS: { key: TimeReportKey; label: string; description: string }[] = [
  {
    key: "balances",
    label: "Leave balances",
    description: "Current-year leave balances by employee and leave type.",
  },
  {
    key: "ledger",
    label: "Leave ledger",
    description: "The immutable leave transaction ledger (latest 200 rows).",
  },
  {
    key: "liability",
    label: "Leave liability",
    description: "Outstanding leave days per type across the company.",
  },
  {
    key: "attendance",
    label: "Attendance",
    description: "Per-employee attendance aggregates for a date range.",
  },
  {
    key: "overtime",
    label: "Overtime",
    description: "Overtime records with approval and payroll-lock status.",
  },
  {
    key: "toil",
    label: "TOIL",
    description: "Time-off-in-lieu balances and credits expiring soon.",
  },
];

const LEAVE_TXN_TYPES = [
  "opening_balance",
  "accrual",
  "annual_entitlement",
  "carry_forward",
  "carry_forward_expiry",
  "pending_reservation",
  "reservation_release",
  "approved_deduction",
  "cancellation_reversal",
  "manual_credit",
  "manual_debit",
  "encashment",
  "adjustment_reversal",
  "termination_adjustment",
  "import_adjustment",
  "toil_credit",
  "expiry",
] as const;

const NOT_SCHEDULED_STATUSES = new Set(["rest_day", "public_holiday", "on_leave"]);
const ABSENT_STATUSES = new Set(["absent", "unauthorised_absence"]);

const selectClass =
  "border-input h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

// Helpers ---------------------------------------------------------------------

function firstString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function validDate(value: string): string {
  return DATE_PATTERN.test(value) ? value : "";
}

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function plusDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function humanise(value: string): string {
  const label = value.replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDays(value: number): string {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 2 });
}

function signedDays(value: number): string {
  return value > 0 ? `+${formatDays(value)}` : formatDays(value);
}

function percent(numerator: number, denominator: number): string {
  return denominator > 0
    ? `${((numerator / denominator) * 100).toFixed(1)}%`
    : "—";
}

interface EmployeeLabel {
  number: string;
  name: string;
}

/** RLS-checked employee number + display name lookup for a set of ids. */
async function employeeLabels(
  supabase: Supabase,
  ids: string[],
): Promise<Map<string, EmployeeLabel>> {
  const labels = new Map<string, EmployeeLabel>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return labels;
  const { data } = await supabase
    .from("employees")
    .select("id, employee_number, first_name, surname, preferred_name")
    .in("id", unique);
  for (const e of data ?? []) {
    labels.set(e.id, { number: e.employee_number ?? "—", name: employeeDisplayName(e) });
  }
  return labels;
}

async function fetchLeaveTypes(supabase: Supabase, companyId: string) {
  const { data } = await supabase
    .from("leave_types")
    .select("id, name")
    .or(`company_id.eq.${companyId},company_id.is.null`)
    .eq("is_archived", false)
    .order("sort_order")
    .order("name");
  return data ?? [];
}

/** The company's leave year covering today, else the most recent one. */
async function currentLeaveYear(supabase: Supabase, companyId: string) {
  const today = isoToday();
  const { data: years } = await supabase
    .from("leave_years")
    .select("id, label, start_date, end_date")
    .eq("company_id", companyId)
    .order("start_date", { ascending: false })
    .limit(24);
  return (
    (years ?? []).find((y) => y.start_date <= today && y.end_date >= today) ??
    (years ?? [])[0] ??
    null
  );
}

function EmployeeCell({ who }: { who: EmployeeLabel | undefined }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium">{who?.name ?? "Employee"}</p>
      <p className="text-xs text-muted-foreground">{who?.number ?? "—"}</p>
    </div>
  );
}

function CapNote({ shown, cap }: { shown: number; cap: number }) {
  if (shown < cap) return null;
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      Showing the first {cap} rows — narrow the filters to see everything.
    </p>
  );
}

// (a) Leave balances ------------------------------------------------------------

async function BalancesReport({
  supabase,
  companyId,
  filters,
}: {
  supabase: Supabase;
  companyId: string;
  filters: { leaveType: string; department: string; min: string; max: string };
}) {
  const [year, leaveTypes, departmentsRes] = await Promise.all([
    currentLeaveYear(supabase, companyId),
    fetchLeaveTypes(supabase, companyId),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", companyId)
      .eq("is_archived", false)
      .order("name"),
  ]);
  const departments = departmentsRes.data ?? [];

  let departmentEmployeeIds: string[] | null = null;
  if (filters.department) {
    const { data: assignments } = await supabase
      .from("employee_assignments")
      .select("employee_id")
      .eq("company_id", companyId)
      .eq("assignment_type", "primary")
      .is("effective_to", null)
      .eq("department_id", filters.department)
      .limit(ROW_CAP);
    departmentEmployeeIds = [
      ...new Set((assignments ?? []).map((a) => a.employee_id)),
    ];
  }

  const min = filters.min !== "" ? Number(filters.min) : undefined;
  const max = filters.max !== "" ? Number(filters.max) : undefined;

  let rows: {
    employee_id: string;
    leave_type_id: string;
    opening: number;
    carried_forward: number;
    accrued: number;
    pending: number;
    taken: number;
    available: number;
  }[] = [];
  if (year && (departmentEmployeeIds === null || departmentEmployeeIds.length > 0)) {
    let query = supabase
      .from("leave_balance_projections")
      .select(
        "employee_id, leave_type_id, opening, carried_forward, accrued, pending, taken, available",
      )
      .eq("company_id", companyId)
      .eq("leave_year_id", year.id);
    if (filters.leaveType) query = query.eq("leave_type_id", filters.leaveType);
    if (min !== undefined && Number.isFinite(min)) query = query.gte("available", min);
    if (max !== undefined && Number.isFinite(max)) query = query.lte("available", max);
    if (departmentEmployeeIds) query = query.in("employee_id", departmentEmployeeIds);
    const { data } = await query
      .order("available", { ascending: false })
      .limit(ROW_CAP);
    rows = data ?? [];
  }

  const labels = await employeeLabels(supabase, rows.map((r) => r.employee_id));
  const typeNames = new Map(leaveTypes.map((t) => [t.id, t.name]));
  const sorted = [...rows].sort((a, b) =>
    (labels.get(a.employee_id)?.name ?? "").localeCompare(
      labels.get(b.employee_id)?.name ?? "",
    ),
  );

  const totals = rows.reduce(
    (acc, r) => ({
      opening: acc.opening + r.opening,
      carried: acc.carried + r.carried_forward,
      accrued: acc.accrued + r.accrued,
      pending: acc.pending + r.pending,
      taken: acc.taken + r.taken,
      available: acc.available + r.available,
    }),
    { opening: 0, carried: 0, accrued: 0, pending: 0, taken: 0, available: 0 },
  );

  return (
    <div>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="report" value="balances" />
        <div className="grid gap-1.5">
          <Label htmlFor="filter-leave-type">Leave type</Label>
          <select
            id="filter-leave-type"
            name="leave_type"
            defaultValue={filters.leaveType}
            className={cn(selectClass, "w-48")}
          >
            <option value="">All types</option>
            {leaveTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-department">Department</Label>
          <select
            id="filter-department"
            name="department"
            defaultValue={filters.department}
            className={cn(selectClass, "w-48")}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-min">Min available</Label>
          <Input
            id="filter-min"
            name="min"
            type="number"
            step="0.5"
            defaultValue={filters.min}
            className="w-32"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-max">Max available</Label>
          <Input
            id="filter-max"
            name="max"
            type="number"
            step="0.5"
            defaultValue={filters.max}
            className="w-32"
          />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      {!year ? (
        <EmptyState
          title="No leave year"
          description="No leave year exists for this company yet. Balances appear once leave transactions have been posted."
        />
      ) : sorted.length === 0 ? (
        <EmptyState
          title="No balances"
          description="No leave balances match the current filters."
        />
      ) : (
        <>
          <p className="mb-2 text-sm text-muted-foreground">
            Leave year {year.label} ({formatDate(year.start_date)} –{" "}
            {formatDate(year.end_date)}). Rows flagged Excessive have more than
            40 days available; rows flagged Low have fewer than 2.
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Leave type</TableHead>
                  <TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">Carried</TableHead>
                  <TableHead className="text-right">Accrued</TableHead>
                  <TableHead className="text-right">Pending</TableHead>
                  <TableHead className="text-right">Taken</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead>Flag</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((r) => (
                  <TableRow key={`${r.employee_id}-${r.leave_type_id}`}>
                    <TableCell>
                      <EmployeeCell who={labels.get(r.employee_id)} />
                    </TableCell>
                    <TableCell>
                      {typeNames.get(r.leave_type_id) ?? "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(r.opening)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(r.carried_forward)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(r.accrued)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(r.pending)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(r.taken)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatDays(r.available)}
                    </TableCell>
                    <TableCell>
                      {r.available > 40 ? (
                        <Badge variant="destructive">Excessive</Badge>
                      ) : r.available < 2 ? (
                        <Badge variant="outline">Low</Badge>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/50 font-medium">
                  <TableCell>Totals</TableCell>
                  <TableCell>{rows.length} rows</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.opening)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.carried)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.accrued)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.pending)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.taken)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.available)}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <CapNote shown={rows.length} cap={ROW_CAP} />
        </>
      )}
    </div>
  );
}

// (b) Leave ledger ---------------------------------------------------------------

async function LedgerReport({
  supabase,
  companyId,
  filters,
}: {
  supabase: Supabase;
  companyId: string;
  filters: { q: string; leaveType: string; txn: string; from: string; to: string };
}) {
  const leaveTypes = await fetchLeaveTypes(supabase, companyId);

  let searchedEmployeeIds: string[] | null = null;
  const term = filters.q.replace(/[,()"'\\%]/g, " ").trim();
  if (term) {
    const pattern = `%${term}%`;
    const { data: matches } = await supabase
      .from("employees")
      .select("id")
      .eq("company_id", companyId)
      .or(
        `employee_number.ilike."${pattern}",first_name.ilike."${pattern}",surname.ilike."${pattern}",preferred_name.ilike."${pattern}"`,
      )
      .limit(50);
    searchedEmployeeIds = (matches ?? []).map((e) => e.id);
  }

  let rows: {
    id: string;
    employee_id: string;
    leave_type_id: string;
    txn_type: string;
    amount: number;
    effective_date: string;
    reason: string | null;
    idempotency_key: string;
  }[] = [];
  if (searchedEmployeeIds === null || searchedEmployeeIds.length > 0) {
    let query = supabase
      .from("leave_ledger")
      .select(
        "id, employee_id, leave_type_id, txn_type, amount, effective_date, reason, idempotency_key",
      )
      .eq("company_id", companyId);
    if (searchedEmployeeIds) query = query.in("employee_id", searchedEmployeeIds);
    if (filters.leaveType) query = query.eq("leave_type_id", filters.leaveType);
    if (filters.txn) query = query.eq("txn_type", filters.txn);
    if (filters.from) query = query.gte("effective_date", filters.from);
    if (filters.to) query = query.lte("effective_date", filters.to);
    const { data } = await query
      .order("created_at", { ascending: false })
      .limit(LEDGER_CAP);
    rows = data ?? [];
  }

  const labels = await employeeLabels(supabase, rows.map((r) => r.employee_id));
  const typeNames = new Map(leaveTypes.map((t) => [t.id, t.name]));

  return (
    <div>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="report" value="ledger" />
        <div className="grid gap-1.5">
          <Label htmlFor="filter-q">Employee</Label>
          <Input
            id="filter-q"
            name="q"
            defaultValue={filters.q}
            placeholder="Number or name"
            className="w-48"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-ledger-type">Leave type</Label>
          <select
            id="filter-ledger-type"
            name="leave_type"
            defaultValue={filters.leaveType}
            className={cn(selectClass, "w-44")}
          >
            <option value="">All types</option>
            {leaveTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-txn">Transaction</Label>
          <select
            id="filter-txn"
            name="txn"
            defaultValue={filters.txn}
            className={cn(selectClass, "w-48")}
          >
            <option value="">All transactions</option>
            {LEAVE_TXN_TYPES.map((t) => (
              <option key={t} value={t}>
                {humanise(t)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-from">From</Label>
          <Input
            id="filter-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-to">To</Label>
          <Input
            id="filter-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="w-40"
          />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title="No ledger entries"
          description="No leave transactions match the current filters."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Leave type</TableHead>
                  <TableHead>Transaction</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Idempotency key</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(r.effective_date)}
                    </TableCell>
                    <TableCell>
                      <EmployeeCell who={labels.get(r.employee_id)} />
                    </TableCell>
                    <TableCell>{typeNames.get(r.leave_type_id) ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{humanise(r.txn_type)}</Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium tabular-nums",
                        r.amount < 0 && "text-destructive",
                      )}
                    >
                      {signedDays(r.amount)}
                    </TableCell>
                    <TableCell className="max-w-52 truncate text-muted-foreground">
                      {r.reason ?? "—"}
                    </TableCell>
                    <TableCell
                      className="font-mono text-xs"
                      title={r.idempotency_key}
                    >
                      {r.idempotency_key.length > 18
                        ? `${r.idempotency_key.slice(0, 18)}…`
                        : r.idempotency_key}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <CapNote shown={rows.length} cap={LEDGER_CAP} />
        </>
      )}
    </div>
  );
}

// (c) Leave liability -------------------------------------------------------------

async function LiabilityReport({
  supabase,
  companyId,
}: {
  supabase: Supabase;
  companyId: string;
}) {
  const year = await currentLeaveYear(supabase, companyId);
  const leaveTypes = await fetchLeaveTypes(supabase, companyId);

  let rows: { employee_id: string; leave_type_id: string; available: number }[] =
    [];
  if (year) {
    const { data } = await supabase
      .from("leave_balance_projections")
      .select("employee_id, leave_type_id, available")
      .eq("company_id", companyId)
      .eq("leave_year_id", year.id)
      .limit(ROW_CAP);
    rows = data ?? [];
  }

  const typeNames = new Map(leaveTypes.map((t) => [t.id, t.name]));
  const byType = new Map<string, { days: number; employees: Set<string> }>();
  for (const r of rows) {
    const entry =
      byType.get(r.leave_type_id) ?? { days: 0, employees: new Set<string>() };
    entry.days += r.available;
    entry.employees.add(r.employee_id);
    byType.set(r.leave_type_id, entry);
  }
  const sorted = [...byType.entries()].sort((a, b) => b[1].days - a[1].days);
  const totalDays = sorted.reduce((acc, [, e]) => acc + e.days, 0);

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        Days only — the monetary valuation of leave liability arrives with
        payroll in Phase 4.
      </p>
      {!year || sorted.length === 0 ? (
        <EmptyState
          title="No liability data"
          description="Leave liability appears once balances exist for the current leave year."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Leave type</TableHead>
                  <TableHead className="text-right">Employees</TableHead>
                  <TableHead className="text-right">
                    Total available days
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(([typeId, entry]) => (
                  <TableRow key={typeId}>
                    <TableCell>{typeNames.get(typeId) ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {entry.employees.size}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatDays(entry.days)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/50 font-medium">
                  <TableCell>Total ({year.label})</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totalDays)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <CapNote shown={rows.length} cap={ROW_CAP} />
        </>
      )}
    </div>
  );
}

// (d) Attendance --------------------------------------------------------------------

async function AttendanceReport({
  supabase,
  companyId,
  filters,
}: {
  supabase: Supabase;
  companyId: string;
  filters: { from: string; to: string };
}) {
  const { data } = await supabase
    .from("attendance_records")
    .select("employee_id, status, late_minutes, overtime_minutes")
    .eq("company_id", companyId)
    .gte("work_date", filters.from)
    .lte("work_date", filters.to)
    .order("work_date", { ascending: false })
    .limit(ROW_CAP);
  const rows = data ?? [];

  interface Agg {
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    lateMinutes: number;
    overtimeMinutes: number;
    scheduled: number;
  }
  const byEmployee = new Map<string, Agg>();
  for (const r of rows) {
    const agg = byEmployee.get(r.employee_id) ?? {
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
      lateMinutes: 0,
      overtimeMinutes: 0,
      scheduled: 0,
    };
    if (r.status === "present") agg.present += 1;
    if (r.status === "late") agg.late += 1;
    if (ABSENT_STATUSES.has(r.status)) agg.absent += 1;
    if (r.status === "on_leave") agg.onLeave += 1;
    if (!NOT_SCHEDULED_STATUSES.has(r.status)) agg.scheduled += 1;
    agg.lateMinutes += r.late_minutes;
    agg.overtimeMinutes += r.overtime_minutes;
    byEmployee.set(r.employee_id, agg);
  }

  const labels = await employeeLabels(supabase, [...byEmployee.keys()]);
  const sorted = [...byEmployee.entries()].sort((a, b) =>
    (labels.get(a[0])?.name ?? "").localeCompare(labels.get(b[0])?.name ?? ""),
  );

  const company = [...byEmployee.values()].reduce(
    (acc, a) => ({
      attended: acc.attended + a.present + a.late,
      absent: acc.absent + a.absent,
      scheduled: acc.scheduled + a.scheduled,
    }),
    { attended: 0, absent: 0, scheduled: 0 },
  );

  return (
    <div>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="report" value="attendance" />
        <div className="grid gap-1.5">
          <Label htmlFor="filter-att-from">From</Label>
          <Input
            id="filter-att-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-att-to">To</Label>
          <Input
            id="filter-att-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="w-40"
          />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Attendance rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              {percent(company.attended, company.scheduled)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Absenteeism
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              {percent(company.absent, company.scheduled)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total days lost
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              {company.absent.toLocaleString("en-GB")}
            </p>
          </CardContent>
        </Card>
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="No attendance records"
          description="No attendance records exist for the selected date range."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead className="text-right">Present</TableHead>
                  <TableHead className="text-right">Late</TableHead>
                  <TableHead className="text-right">Absent</TableHead>
                  <TableHead className="text-right">On leave</TableHead>
                  <TableHead className="text-right">Late min</TableHead>
                  <TableHead className="text-right">OT min</TableHead>
                  <TableHead className="text-right">Attendance</TableHead>
                  <TableHead className="text-right">Absenteeism</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(([employeeId, agg]) => (
                  <TableRow key={employeeId}>
                    <TableCell>
                      <EmployeeCell who={labels.get(employeeId)} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.present}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.late}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.absent}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.onLeave}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.lateMinutes.toLocaleString("en-GB")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.overtimeMinutes.toLocaleString("en-GB")}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {percent(agg.present + agg.late, agg.scheduled)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {percent(agg.absent, agg.scheduled)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Rates use scheduled days as the denominator — records other than
            rest days, public holidays, and on-leave days.
          </p>
          <CapNote shown={rows.length} cap={ROW_CAP} />
        </>
      )}
    </div>
  );
}

// (e) Overtime ------------------------------------------------------------------------

const OT_STATUS_VARIANTS: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  approved: "default",
  pending_review: "outline",
  rejected: "destructive",
  converted_toil: "secondary",
};

async function OvertimeReport({
  supabase,
  companyId,
  filters,
}: {
  supabase: Supabase;
  companyId: string;
  filters: { from: string; to: string };
}) {
  const [{ data: rows }, { data: types }] = await Promise.all([
    supabase
      .from("overtime_records")
      .select(
        "id, employee_id, overtime_type_id, work_date, minutes, status, locked_by_payroll",
      )
      .eq("company_id", companyId)
      .gte("work_date", filters.from)
      .lte("work_date", filters.to)
      .order("work_date", { ascending: false })
      .limit(ROW_CAP),
    supabase.from("overtime_types").select("id, name").eq("company_id", companyId),
  ]);
  const records = rows ?? [];
  const typeNames = new Map((types ?? []).map((t) => [t.id, t.name]));
  const labels = await employeeLabels(
    supabase,
    records.map((r) => r.employee_id),
  );

  const byType = new Map<string, { minutes: number; count: number }>();
  for (const r of records) {
    const entry = byType.get(r.overtime_type_id) ?? { minutes: 0, count: 0 };
    entry.minutes += r.minutes;
    entry.count += 1;
    byType.set(r.overtime_type_id, entry);
  }
  const typeTotals = [...byType.entries()].sort(
    (a, b) => b[1].minutes - a[1].minutes,
  );

  return (
    <div>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="report" value="overtime" />
        <div className="grid gap-1.5">
          <Label htmlFor="filter-ot-from">From</Label>
          <Input
            id="filter-ot-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-ot-to">To</Label>
          <Input
            id="filter-ot-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="w-40"
          />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <p className="mb-4 text-sm text-muted-foreground">
        Approved rows are the Phase 4 payroll interface.
      </p>

      {records.length === 0 ? (
        <EmptyState
          title="No overtime records"
          description="No overtime records exist for the selected date range."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Minutes</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(r.work_date)}
                    </TableCell>
                    <TableCell>
                      <EmployeeCell who={labels.get(r.employee_id)} />
                    </TableCell>
                    <TableCell>
                      {typeNames.get(r.overtime_type_id) ?? "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.minutes.toLocaleString("en-GB")}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant={OT_STATUS_VARIANTS[r.status] ?? "secondary"}
                        >
                          {humanise(r.status)}
                        </Badge>
                        {r.locked_by_payroll ? (
                          <Badge variant="outline">Locked</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <CapNote shown={records.length} cap={ROW_CAP} />

          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base">Totals by type</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Overtime type</TableHead>
                      <TableHead className="text-right">Records</TableHead>
                      <TableHead className="text-right">Total minutes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {typeTotals.map(([typeId, entry]) => (
                      <TableRow key={typeId}>
                        <TableCell>{typeNames.get(typeId) ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {entry.count}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {entry.minutes.toLocaleString("en-GB")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

// (f) TOIL ---------------------------------------------------------------------------

async function ToilReport({
  supabase,
  companyId,
}: {
  supabase: Supabase;
  companyId: string;
}) {
  const today = isoToday();
  const expiryCutoff = plusDays(today, 30);

  const { data } = await supabase
    .from("time_off_in_lieu_ledger")
    .select("employee_id, txn_type, hours, expiry_date")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(ROW_CAP);
  const rows = data ?? [];

  const byEmployee = new Map<
    string,
    { credited: number; debited: number; expiring: number }
  >();
  for (const r of rows) {
    const agg =
      byEmployee.get(r.employee_id) ?? { credited: 0, debited: 0, expiring: 0 };
    if (r.txn_type === "credit" || r.txn_type === "reversal") {
      agg.credited += r.hours;
    } else {
      agg.debited += r.hours;
    }
    if (
      r.txn_type === "credit" &&
      r.expiry_date &&
      r.expiry_date >= today &&
      r.expiry_date <= expiryCutoff
    ) {
      agg.expiring += r.hours;
    }
    byEmployee.set(r.employee_id, agg);
  }

  const labels = await employeeLabels(supabase, [...byEmployee.keys()]);
  const sorted = [...byEmployee.entries()].sort((a, b) =>
    (labels.get(a[0])?.name ?? "").localeCompare(labels.get(b[0])?.name ?? ""),
  );
  const totals = sorted.reduce(
    (acc, [, a]) => ({
      balance: acc.balance + (a.credited - a.debited),
      expiring: acc.expiring + a.expiring,
    }),
    { balance: 0, expiring: 0 },
  );

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        Balances in hours from the time-off-in-lieu ledger. Expiring hours are
        credits with an expiry date within the next 30 days.
      </p>
      {sorted.length === 0 ? (
        <EmptyState
          title="No TOIL entries"
          description="Time-off-in-lieu balances appear once overtime is converted to TOIL."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead className="text-right">Credited (h)</TableHead>
                  <TableHead className="text-right">Debited (h)</TableHead>
                  <TableHead className="text-right">Balance (h)</TableHead>
                  <TableHead className="text-right">
                    Expiring ≤30 days (h)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(([employeeId, agg]) => (
                  <TableRow key={employeeId}>
                    <TableCell>
                      <EmployeeCell who={labels.get(employeeId)} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(agg.credited)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDays(agg.debited)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatDays(agg.credited - agg.debited)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {agg.expiring > 0 ? (
                        <Badge variant="destructive">
                          {formatDays(agg.expiring)}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/50 font-medium">
                  <TableCell>Totals</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.balance)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDays(totals.expiring)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <CapNote shown={rows.length} cap={ROW_CAP} />
        </>
      )}
    </div>
  );
}

// Page ---------------------------------------------------------------------------------

export default async function TimeReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission(PERMISSIONS.REPORTS_READ);
  const activeCompany = await getActiveCompany(ctx);
  const params = await searchParams;

  const requested = firstString(params.report);
  const report: TimeReportKey = REPORTS.some((r) => r.key === requested)
    ? (requested as TimeReportKey)
    : "balances";
  const active = REPORTS.find((r) => r.key === report) ?? REPORTS[0];

  const today = isoToday();
  const monthStart = `${today.slice(0, 8)}01`;

  const balancesFilters = {
    leaveType: firstString(params.leave_type),
    department: firstString(params.department),
    min: firstString(params.min),
    max: firstString(params.max),
  };
  const ledgerFilters = {
    q: firstString(params.q),
    leaveType: firstString(params.leave_type),
    txn: firstString(params.txn),
    from: validDate(firstString(params.from)),
    to: validDate(firstString(params.to)),
  };
  const rangeFilters = {
    from: validDate(firstString(params.from)) || monthStart,
    to: validDate(firstString(params.to)) || today,
  };

  const canExportLeave = ctx.permissions.has(PERMISSIONS.LEAVE_EXPORT);
  const canExportAttendance = ctx.permissions.has(PERMISSIONS.ATTENDANCE_EXPORT);
  const exportFilters: Record<TimeReportKey, Record<string, string>> = {
    balances: {
      leave_type: balancesFilters.leaveType,
      department: balancesFilters.department,
      min: balancesFilters.min,
      max: balancesFilters.max,
    },
    ledger: {
      q: ledgerFilters.q,
      leave_type: ledgerFilters.leaveType,
      txn: ledgerFilters.txn,
      from: ledgerFilters.from,
      to: ledgerFilters.to,
    },
    liability: {},
    attendance: rangeFilters,
    overtime: rangeFilters,
    toil: {},
  };
  const canExportActive =
    report === "attendance" || report === "overtime"
      ? canExportAttendance
      : canExportLeave;

  const supabase = await getServerSupabase();

  return (
    <div>
      <PageHeader
        title="Time reports"
        description={
          activeCompany
            ? `Leave, attendance, and overtime reporting for ${activeCompany.name}.`
            : "Leave, attendance, and overtime reporting."
        }
      >
        {activeCompany && canExportActive ? (
          <ExportReportButton report={report} filters={exportFilters[report]} />
        ) : null}
      </PageHeader>

      <nav
        aria-label="Report tabs"
        className="mb-4 flex w-fit max-w-full flex-wrap gap-1 rounded-lg border p-1"
      >
        {REPORTS.map((r) => (
          <Link
            key={r.key}
            href={`/reports/time?report=${r.key}`}
            aria-current={r.key === report ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              r.key === report
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      <p className="mb-4 text-sm text-muted-foreground">{active.description}</p>

      {!activeCompany ? (
        <EmptyState
          title="No active company"
          description="No company is assigned to your account yet. Contact your administrator."
        />
      ) : report === "balances" ? (
        <BalancesReport
          supabase={supabase}
          companyId={activeCompany.id}
          filters={balancesFilters}
        />
      ) : report === "ledger" ? (
        <LedgerReport
          supabase={supabase}
          companyId={activeCompany.id}
          filters={ledgerFilters}
        />
      ) : report === "liability" ? (
        <LiabilityReport supabase={supabase} companyId={activeCompany.id} />
      ) : report === "attendance" ? (
        <AttendanceReport
          supabase={supabase}
          companyId={activeCompany.id}
          filters={rangeFilters}
        />
      ) : report === "overtime" ? (
        <OvertimeReport
          supabase={supabase}
          companyId={activeCompany.id}
          filters={rangeFilters}
        />
      ) : (
        <ToilReport supabase={supabase} companyId={activeCompany.id} />
      )}
    </div>
  );
}
