import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { ImportAttendanceDialog } from "./import-attendance";
import {
  DetectAbsencesButton,
  FinaliseDayDialog,
  ManualClockDialog,
  ReviewAbsenceDialog,
} from "./admin-forms";

export const metadata: Metadata = { title: "Attendance administration" };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const ATTENDANCE_STATUSES = [
  "present",
  "absent",
  "late",
  "on_leave",
  "sick",
  "remote",
  "travel",
  "training",
  "public_holiday",
  "rest_day",
  "suspended",
  "authorised_absence",
  "unauthorised_absence",
  "partial",
  "missing_clock_in",
  "missing_clock_out",
  "exception",
] as const;

const STATUS_BADGES: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  present: "default",
  late: "destructive",
  absent: "destructive",
  unauthorised_absence: "destructive",
  missing_clock_in: "outline",
  missing_clock_out: "outline",
  exception: "outline",
};

const ABSENCE_STATUS_BADGES: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  detected: "destructive",
  awaiting_explanation: "destructive",
  explained: "secondary",
  manager_review: "secondary",
  hr_review: "default",
};

function humanise(value: string): string {
  return value.replaceAll("_", " ");
}

function formatDay(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMinutes(minutes: number): string {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function makeTimeFormatter(timezone: string) {
  return (value: string | null): string => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    try {
      return date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timezone,
      });
    } catch {
      return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    }
  };
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function AttendanceAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.ATTENDANCE_ADMIN);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Attendance administration"
          description="Daily register, absence review, and finalisation."
        />
        <EmptyState
          title="No active company"
          description="No company is visible to your account. Contact your administrator."
        />
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const date = DATE_PATTERN.test(params.date ?? "") ? params.date! : today;
  const statusFilter = ATTENDANCE_STATUSES.includes(
    (params.status ?? "") as (typeof ATTENDANCE_STATUSES)[number],
  )
    ? params.status!
    : "";

  const supabase = await getServerSupabase();

  let recordsQuery = supabase
    .from("attendance_records")
    .select("*")
    .eq("company_id", activeCompany.id)
    .eq("work_date", date);
  if (statusFilter) recordsQuery = recordsQuery.eq("status", statusFilter);

  const [
    { data: records },
    { data: activeEmployees },
    { data: shiftTemplates },
    { data: reviewQueue },
    { data: unexplained },
  ] = await Promise.all([
    recordsQuery,
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name"),
    supabase
      .from("shift_templates")
      .select("id, code, name")
      .eq("company_id", activeCompany.id),
    supabase
      .from("absence_records")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", ["explained", "manager_review", "hr_review"])
      .order("absence_date", { ascending: false })
      .limit(100),
    supabase
      .from("absence_records")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", ["detected", "awaiting_explanation"])
      .order("absence_date", { ascending: false })
      .limit(100),
  ]);

  const registerRows = records ?? [];
  const queueRows = reviewQueue ?? [];
  const unexplainedRows = unexplained ?? [];

  // Batch-resolve employee names: active list first, then any referenced
  // employee missing from it (archived, transferred) in one extra read.
  const names = new Map<string, string>();
  for (const e of activeEmployees ?? []) names.set(e.id, employeeDisplayName(e));
  const referencedIds = new Set<string>([
    ...registerRows.map((r) => r.employee_id),
    ...queueRows.map((a) => a.employee_id),
    ...unexplainedRows.map((a) => a.employee_id),
  ]);
  const missingIds = [...referencedIds].filter((id) => !names.has(id));
  if (missingIds.length > 0) {
    const { data: extra } = await supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name")
      .in("id", missingIds);
    for (const e of extra ?? []) names.set(e.id, employeeDisplayName(e));
  }

  // Latest explanation per absence in the review queue.
  const latestExplanations = new Map<string, string>();
  if (queueRows.length > 0) {
    const { data: explanations } = await supabase
      .from("absence_explanations")
      .select("absence_id, explanation, submitted_at")
      .in("absence_id", queueRows.map((a) => a.id))
      .order("submitted_at", { ascending: false });
    for (const ex of explanations ?? []) {
      if (!latestExplanations.has(ex.absence_id)) {
        latestExplanations.set(ex.absence_id, ex.explanation);
      }
    }
  }

  const shiftNames = new Map((shiftTemplates ?? []).map((s) => [s.id, s.code]));
  const employeeOptions = (activeEmployees ?? []).map((e) => ({
    id: e.id,
    name: `${employeeDisplayName(e)} (${e.employee_number})`,
  }));

  const sortedRegister = [...registerRows].sort((a, b) =>
    (names.get(a.employee_id) ?? "").localeCompare(names.get(b.employee_id) ?? ""),
  );
  const formatTime = makeTimeFormatter(activeCompany.timezone);
  const isPastDate = date < today;

  const qs = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ date, status: statusFilter, ...overrides })) {
      if (v) next.set(k, v);
    }
    const s = next.toString();
    return s ? `?${s}` : "";
  };

  return (
    <div>
      <PageHeader
        title="Attendance administration"
        description={`Daily register, absence review, and finalisation for ${activeCompany.name}.`}
      >
        <ManualClockDialog employees={employeeOptions} />
        <ImportAttendanceDialog companyId={activeCompany.id} />
        <DetectAbsencesButton date={date} enabled={isPastDate} />
        <FinaliseDayDialog date={date} enabled={isPastDate} />
      </PageHeader>

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3" aria-label="Filter register">
        <div className="grid gap-1.5">
          <Label htmlFor="filter-date">Date</Label>
          <Input id="filter-date" name="date" type="date" defaultValue={date} className="w-40" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-status">Status</Label>
          <select
            id="filter-status"
            name="status"
            defaultValue={statusFilter}
            className="border-input h-9 w-48 rounded-md border bg-transparent px-3 text-sm shadow-xs"
          >
            <option value="">All statuses</option>
            {ATTENDANCE_STATUSES.map((s) => (
              <option key={s} value={s}>{humanise(s)}</option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">Apply</Button>
        <div className="ml-auto flex gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href={`/attendance/admin${qs({ date: shiftDate(date, -1) })}`}>
              ← Previous day
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={`/attendance/admin${qs({ date: shiftDate(date, 1) })}`}>
              Next day →
            </Link>
          </Button>
        </div>
      </form>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Daily register — {formatDay(date)}</CardTitle>
            <CardDescription>
              {sortedRegister.length} attendance record
              {sortedRegister.length === 1 ? "" : "s"}
              {statusFilter ? ` with status “${humanise(statusFilter)}”` : ""}. Times shown in{" "}
              {activeCompany.timezone}. Finalised records lock against re-derivation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sortedRegister.length === 0 ? (
              <EmptyState
                title="No attendance records"
                description={
                  statusFilter
                    ? "No records match the selected status on this date."
                    : "No attendance has been derived for this date yet. Records appear as employees clock in or when absences are detected."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>In</TableHead>
                      <TableHead>Out</TableHead>
                      <TableHead>Worked</TableHead>
                      <TableHead>Late</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Flags</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedRegister.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          {names.get(r.employee_id) ?? "Unknown"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.shift_template_id
                            ? shiftNames.get(r.shift_template_id) ?? "—"
                            : "—"}
                        </TableCell>
                        <TableCell>{formatTime(r.clock_in)}</TableCell>
                        <TableCell>{formatTime(r.clock_out)}</TableCell>
                        <TableCell>{formatMinutes(r.worked_minutes)}</TableCell>
                        <TableCell className={r.late_minutes > 0 ? "text-destructive" : "text-muted-foreground"}>
                          {r.late_minutes > 0 ? `${r.late_minutes}m` : "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGES[r.status] ?? "secondary"}>
                            {humanise(r.status)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {r.correction_status !== "none" ? (
                              <Badge variant="outline">
                                {r.correction_status === "pending"
                                  ? "Correction pending"
                                  : "Corrected"}
                              </Badge>
                            ) : null}
                            {r.is_finalised ? (
                              <Badge variant="secondary">Finalised</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Absence review queue</CardTitle>
            <CardDescription>
              Explained absences awaiting a manager or HR decision. Payroll-impact and
              disciplinary flags feed Phases 4 and 6 — nothing happens automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {queueRows.length === 0 ? (
              <EmptyState
                title="Nothing to review"
                description="No explained absences are waiting for a decision."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Explanation</TableHead>
                      <TableHead>Comments</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-20 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queueRows.map((a) => {
                      const explanation = latestExplanations.get(a.id) ?? null;
                      return (
                        <TableRow key={a.id}>
                          <TableCell className="font-medium">
                            {names.get(a.employee_id) ?? "Unknown"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {formatDay(a.absence_date)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {humanise(a.category)}
                          </TableCell>
                          <TableCell className="max-w-64 truncate text-muted-foreground">
                            {explanation ?? "—"}
                          </TableCell>
                          <TableCell className="max-w-52 truncate text-muted-foreground">
                            {[
                              a.manager_comment ? `Mgr: ${a.manager_comment}` : null,
                              a.hr_comment ? `HR: ${a.hr_comment}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant={ABSENCE_STATUS_BADGES[a.status] ?? "secondary"}>
                              {humanise(a.status)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <ReviewAbsenceDialog
                              absence={{
                                id: a.id,
                                employeeName: names.get(a.employee_id) ?? "Unknown",
                                date: formatDay(a.absence_date),
                                category: humanise(a.category),
                                explanation,
                                managerComment: a.manager_comment,
                                hrComment: a.hr_comment,
                                payrollImpact: a.payroll_impact,
                                disciplinaryFlag: a.disciplinary_flag,
                              }}
                            />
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

        <Card>
          <CardHeader>
            <CardTitle>
              Unexplained absences
              {unexplainedRows.length > 0 ? ` (${unexplainedRows.length})` : ""}
            </CardTitle>
            <CardDescription>
              Detected absences still waiting for an employee explanation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {unexplainedRows.length === 0 ? (
              <EmptyState
                title="No unexplained absences"
                description="Every detected absence has been explained or resolved."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Detected</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {unexplainedRows.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium">
                          {names.get(a.employee_id) ?? "Unknown"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDay(a.absence_date)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={ABSENCE_STATUS_BADGES[a.status] ?? "secondary"}>
                            {humanise(a.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(a.created_at).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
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
