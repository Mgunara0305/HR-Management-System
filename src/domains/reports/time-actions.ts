"use server";

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { writeAudit } from "@/lib/audit";
import { employeeDisplayName } from "@/domains/employees/queries";
import {
  AppError,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import { parseOrThrow, uuidSchema } from "@/lib/validation";
import type { Database, Json } from "@/lib/database/types";

/**
 * Time & leave report CSV exports (Phase 3).
 *
 * Every action re-runs its report query server-side under RLS — the client
 * sends only filter values, never data. Exports exclude identity numbers by
 * construction and are audited as 'report.exported'.
 */

export interface TimeReportCsv {
  csv: string;
  fileName: string;
  rowCount: number;
}

type Supabase = SupabaseClient<Database>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ROW_CAP = 500;
const LEDGER_CAP = 200;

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

// Filter field schemas ("" from a native form control means "not set") ------

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const optionalUuid = z.preprocess(emptyToUndefined, uuidSchema.optional());
const optionalDate = z.preprocess(
  emptyToUndefined,
  z.string().regex(DATE_PATTERN, "Invalid date").optional(),
);
const optionalNumber = z.preprocess((v) => {
  if (typeof v !== "string" || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}, z.number().optional());

const balancesFiltersSchema = z.object({
  leave_type: optionalUuid,
  department: optionalUuid,
  min: optionalNumber,
  max: optionalNumber,
});

const ledgerFiltersSchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  leave_type: optionalUuid,
  txn: z.preprocess(emptyToUndefined, z.enum(LEAVE_TXN_TYPES).optional()),
  from: optionalDate,
  to: optionalDate,
});

const rangeFiltersSchema = z.object({
  from: optionalDate,
  to: optionalDate,
});

// Shared helpers -------------------------------------------------------------

function csvCell(value: string | number | null | undefined): string {
  const v = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

function csvLine(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(",");
}

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function plusDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Resolve caller, permission, active company, and a request-scoped client. */
async function exportContext(permission: PermissionKey) {
  const ctx = await requirePermission(permission);
  const company = await getActiveCompany(ctx);
  if (!company) {
    throw new AppError("NOT_FOUND", "No active company is available.");
  }
  const supabase = await getServerSupabase();
  return { ctx, company, supabase };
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

async function leaveTypeNames(
  supabase: Supabase,
  companyId: string,
): Promise<Map<string, string>> {
  const { data } = await supabase
    .from("leave_types")
    .select("id, name")
    .or(`company_id.eq.${companyId},company_id.is.null`);
  return new Map((data ?? []).map((t) => [t.id, t.name]));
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

async function auditExport(
  report: string,
  companyId: string,
  rows: number,
  filters: Record<string, string | number | undefined>,
): Promise<void> {
  const cleaned: Record<string, Json> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) cleaned[key] = value;
  }
  await writeAudit({
    action: "report.exported",
    entityType: "reports",
    companyId,
    newValues: { report, rows, filters: cleaned },
  });
}

// (a) Leave balances ---------------------------------------------------------

export async function exportLeaveBalancesCsvAction(
  rawFilters: Record<string, string>,
): Promise<ActionResult<TimeReportCsv>> {
  try {
    const { company, supabase } = await exportContext(PERMISSIONS.LEAVE_EXPORT);
    const filters = parseOrThrow(balancesFiltersSchema, rawFilters);

    const year = await currentLeaveYear(supabase, company.id);
    if (!year) {
      throw new AppError("NOT_FOUND", "No leave year exists for this company yet.");
    }

    let departmentEmployeeIds: string[] | null = null;
    if (filters.department) {
      const { data: assignments } = await supabase
        .from("employee_assignments")
        .select("employee_id")
        .eq("company_id", company.id)
        .eq("assignment_type", "primary")
        .is("effective_to", null)
        .eq("department_id", filters.department)
        .limit(ROW_CAP);
      departmentEmployeeIds = [
        ...new Set((assignments ?? []).map((a) => a.employee_id)),
      ];
    }

    let query = supabase
      .from("leave_balance_projections")
      .select(
        "employee_id, leave_type_id, opening, carried_forward, accrued, pending, taken, available",
      )
      .eq("company_id", company.id)
      .eq("leave_year_id", year.id);
    if (filters.leave_type) query = query.eq("leave_type_id", filters.leave_type);
    if (filters.min !== undefined) query = query.gte("available", filters.min);
    if (filters.max !== undefined) query = query.lte("available", filters.max);
    if (departmentEmployeeIds) {
      if (departmentEmployeeIds.length === 0) {
        query = query.in("employee_id", ["00000000-0000-0000-0000-000000000000"]);
      } else {
        query = query.in("employee_id", departmentEmployeeIds);
      }
    }
    const { data: rows } = await query
      .order("available", { ascending: false })
      .limit(ROW_CAP);
    const projections = rows ?? [];

    const [labels, typeNames] = await Promise.all([
      employeeLabels(supabase, projections.map((r) => r.employee_id)),
      leaveTypeNames(supabase, company.id),
    ]);

    const lines = [
      csvLine([
        "Employee number",
        "Employee",
        "Leave type",
        "Opening",
        "Carried forward",
        "Accrued",
        "Pending",
        "Taken",
        "Available",
        "Flag",
      ]),
    ];
    for (const r of projections) {
      const who = labels.get(r.employee_id);
      lines.push(
        csvLine([
          who?.number ?? "",
          who?.name ?? "Employee",
          typeNames.get(r.leave_type_id) ?? "",
          r.opening,
          r.carried_forward,
          r.accrued,
          r.pending,
          r.taken,
          r.available,
          r.available > 40 ? "excessive" : r.available < 2 ? "low" : "",
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("leave_balances", company.id, rowCount, {
      leave_year: year.label,
      leave_type: filters.leave_type,
      department: filters.department,
      min_available: filters.min,
      max_available: filters.max,
    });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `leave-balances-${isoToday()}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// (b) Leave ledger ------------------------------------------------------------

export async function exportLeaveLedgerCsvAction(
  rawFilters: Record<string, string>,
): Promise<ActionResult<TimeReportCsv>> {
  try {
    const { company, supabase } = await exportContext(PERMISSIONS.LEAVE_EXPORT);
    const filters = parseOrThrow(ledgerFiltersSchema, rawFilters);

    let searchedEmployeeIds: string[] | null = null;
    const term = filters.q?.replace(/[,()"'\\%]/g, " ").trim();
    if (term) {
      const pattern = `%${term}%`;
      const { data: matches } = await supabase
        .from("employees")
        .select("id")
        .eq("company_id", company.id)
        .or(
          `employee_number.ilike."${pattern}",first_name.ilike."${pattern}",surname.ilike."${pattern}",preferred_name.ilike."${pattern}"`,
        )
        .limit(50);
      searchedEmployeeIds = (matches ?? []).map((e) => e.id);
    }

    let query = supabase
      .from("leave_ledger")
      .select(
        "id, employee_id, leave_type_id, txn_type, amount, effective_date, reason, idempotency_key, created_at",
      )
      .eq("company_id", company.id);
    if (searchedEmployeeIds) {
      query = query.in(
        "employee_id",
        searchedEmployeeIds.length > 0
          ? searchedEmployeeIds
          : ["00000000-0000-0000-0000-000000000000"],
      );
    }
    if (filters.leave_type) query = query.eq("leave_type_id", filters.leave_type);
    if (filters.txn) query = query.eq("txn_type", filters.txn);
    if (filters.from) query = query.gte("effective_date", filters.from);
    if (filters.to) query = query.lte("effective_date", filters.to);
    const { data: rows } = await query
      .order("created_at", { ascending: false })
      .limit(LEDGER_CAP);
    const ledger = rows ?? [];

    const [labels, typeNames] = await Promise.all([
      employeeLabels(supabase, ledger.map((r) => r.employee_id)),
      leaveTypeNames(supabase, company.id),
    ]);

    const lines = [
      csvLine([
        "Effective date",
        "Employee number",
        "Employee",
        "Leave type",
        "Transaction",
        "Amount",
        "Reason",
        "Idempotency key",
      ]),
    ];
    for (const r of ledger) {
      const who = labels.get(r.employee_id);
      lines.push(
        csvLine([
          r.effective_date,
          who?.number ?? "",
          who?.name ?? "Employee",
          typeNames.get(r.leave_type_id) ?? "",
          r.txn_type.replaceAll("_", " "),
          r.amount,
          r.reason ?? "",
          r.idempotency_key,
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("leave_ledger", company.id, rowCount, {
      search: term || undefined,
      leave_type: filters.leave_type,
      txn_type: filters.txn,
      from: filters.from,
      to: filters.to,
    });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `leave-ledger-${isoToday()}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// (c) Leave liability ----------------------------------------------------------

export async function exportLeaveLiabilityCsvAction(): Promise<
  ActionResult<TimeReportCsv>
> {
  try {
    const { company, supabase } = await exportContext(PERMISSIONS.LEAVE_EXPORT);

    const year = await currentLeaveYear(supabase, company.id);
    if (!year) {
      throw new AppError("NOT_FOUND", "No leave year exists for this company yet.");
    }

    const { data: rows } = await supabase
      .from("leave_balance_projections")
      .select("employee_id, leave_type_id, available")
      .eq("company_id", company.id)
      .eq("leave_year_id", year.id)
      .limit(ROW_CAP);
    const projections = rows ?? [];

    const typeNames = await leaveTypeNames(supabase, company.id);
    const byType = new Map<string, { days: number; employees: Set<string> }>();
    for (const r of projections) {
      const entry =
        byType.get(r.leave_type_id) ?? { days: 0, employees: new Set<string>() };
      entry.days += r.available;
      entry.employees.add(r.employee_id);
      byType.set(r.leave_type_id, entry);
    }

    const lines = [csvLine(["Leave type", "Employees", "Total available days"])];
    const sorted = [...byType.entries()].sort(
      (a, b) => b[1].days - a[1].days,
    );
    for (const [typeId, entry] of sorted) {
      lines.push(
        csvLine([
          typeNames.get(typeId) ?? "",
          entry.employees.size,
          Math.round(entry.days * 100) / 100,
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("leave_liability", company.id, rowCount, {
      leave_year: year.label,
    });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `leave-liability-${isoToday()}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// (d) Attendance summary --------------------------------------------------------

interface AttendanceAggregate {
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  lateMinutes: number;
  overtimeMinutes: number;
  scheduled: number;
}

const NOT_SCHEDULED_STATUSES = new Set(["rest_day", "public_holiday", "on_leave"]);
const ABSENT_STATUSES = new Set(["absent", "unauthorised_absence"]);

function aggregateAttendance(
  rows: { employee_id: string; status: string; late_minutes: number; overtime_minutes: number }[],
): Map<string, AttendanceAggregate> {
  const byEmployee = new Map<string, AttendanceAggregate>();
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
  return byEmployee;
}

function rate(numerator: number, denominator: number): string {
  return denominator > 0
    ? `${((numerator / denominator) * 100).toFixed(1)}%`
    : "";
}

export async function exportAttendanceSummaryCsvAction(
  rawFilters: Record<string, string>,
): Promise<ActionResult<TimeReportCsv>> {
  try {
    const { company, supabase } = await exportContext(
      PERMISSIONS.ATTENDANCE_EXPORT,
    );
    const filters = parseOrThrow(rangeFiltersSchema, rawFilters);
    const today = isoToday();
    const from = filters.from ?? `${today.slice(0, 8)}01`;
    const to = filters.to ?? today;

    const { data: rows } = await supabase
      .from("attendance_records")
      .select("employee_id, status, late_minutes, overtime_minutes")
      .eq("company_id", company.id)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("work_date", { ascending: false })
      .limit(ROW_CAP);
    const records = rows ?? [];

    const byEmployee = aggregateAttendance(records);
    const labels = await employeeLabels(supabase, [...byEmployee.keys()]);

    const lines = [
      csvLine([
        "Employee number",
        "Employee",
        "Days present",
        "Days late",
        "Days absent",
        "Days on leave",
        "Late minutes",
        "Overtime minutes",
        "Attendance rate",
        "Absenteeism",
      ]),
    ];
    const sorted = [...byEmployee.entries()].sort((a, b) =>
      (labels.get(a[0])?.name ?? "").localeCompare(labels.get(b[0])?.name ?? ""),
    );
    for (const [employeeId, agg] of sorted) {
      const who = labels.get(employeeId);
      lines.push(
        csvLine([
          who?.number ?? "",
          who?.name ?? "Employee",
          agg.present,
          agg.late,
          agg.absent,
          agg.onLeave,
          agg.lateMinutes,
          agg.overtimeMinutes,
          rate(agg.present + agg.late, agg.scheduled),
          rate(agg.absent, agg.scheduled),
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("attendance_summary", company.id, rowCount, { from, to });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `attendance-summary-${from}-to-${to}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// (e) Overtime -------------------------------------------------------------------

export async function exportOvertimeCsvAction(
  rawFilters: Record<string, string>,
): Promise<ActionResult<TimeReportCsv>> {
  try {
    const { company, supabase } = await exportContext(
      PERMISSIONS.ATTENDANCE_EXPORT,
    );
    const filters = parseOrThrow(rangeFiltersSchema, rawFilters);
    const today = isoToday();
    const from = filters.from ?? `${today.slice(0, 8)}01`;
    const to = filters.to ?? today;

    const [{ data: rows }, { data: types }] = await Promise.all([
      supabase
        .from("overtime_records")
        .select(
          "employee_id, overtime_type_id, work_date, minutes, status, locked_by_payroll",
        )
        .eq("company_id", company.id)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("work_date", { ascending: false })
        .limit(ROW_CAP),
      supabase.from("overtime_types").select("id, name").eq("company_id", company.id),
    ]);
    const records = rows ?? [];
    const typeNames = new Map((types ?? []).map((t) => [t.id, t.name]));
    const labels = await employeeLabels(
      supabase,
      records.map((r) => r.employee_id),
    );

    const lines = [
      csvLine([
        "Date",
        "Employee number",
        "Employee",
        "Overtime type",
        "Minutes",
        "Status",
        "Locked by payroll",
      ]),
    ];
    for (const r of records) {
      const who = labels.get(r.employee_id);
      lines.push(
        csvLine([
          r.work_date,
          who?.number ?? "",
          who?.name ?? "Employee",
          typeNames.get(r.overtime_type_id) ?? "",
          r.minutes,
          r.status.replaceAll("_", " "),
          r.locked_by_payroll ? "yes" : "no",
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("overtime", company.id, rowCount, { from, to });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `overtime-${from}-to-${to}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}

// (f) Time off in lieu -------------------------------------------------------------

export async function exportToilCsvAction(): Promise<ActionResult<TimeReportCsv>> {
  try {
    const { company, supabase } = await exportContext(PERMISSIONS.LEAVE_EXPORT);
    const today = isoToday();
    const expiryCutoff = plusDays(today, 30);

    const { data: rows } = await supabase
      .from("time_off_in_lieu_ledger")
      .select("employee_id, txn_type, hours, expiry_date")
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(ROW_CAP);
    const ledger = rows ?? [];

    const byEmployee = new Map<
      string,
      { credited: number; debited: number; expiring: number }
    >();
    for (const r of ledger) {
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

    const lines = [
      csvLine([
        "Employee number",
        "Employee",
        "Credited hours",
        "Debited hours",
        "Balance hours",
        "Hours expiring within 30 days",
      ]),
    ];
    const sorted = [...byEmployee.entries()].sort((a, b) =>
      (labels.get(a[0])?.name ?? "").localeCompare(labels.get(b[0])?.name ?? ""),
    );
    for (const [employeeId, agg] of sorted) {
      const who = labels.get(employeeId);
      lines.push(
        csvLine([
          who?.number ?? "",
          who?.name ?? "Employee",
          Math.round(agg.credited * 100) / 100,
          Math.round(agg.debited * 100) / 100,
          Math.round((agg.credited - agg.debited) * 100) / 100,
          Math.round(agg.expiring * 100) / 100,
        ]),
      );
    }
    const rowCount = lines.length - 1;

    await auditExport("toil_balances", company.id, rowCount, {});

    return ok({
      csv: lines.join("\r\n"),
      fileName: `toil-balances-${today}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}
