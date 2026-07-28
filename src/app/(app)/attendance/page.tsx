import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { ClockButtons, type ClockState } from "./clock-buttons";
import { RequestCorrectionDialog } from "./correction-dialog";
import { RequestSwapDialog, SwapActionButton } from "./swap-forms";
import { ExplainAbsenceDialog } from "./absence-forms";
import { SubmitOvertimeDialog } from "./overtime-forms";
import {
  formatDate,
  formatMinutes,
  formatTime,
  formatWeekday,
  humanise,
  shiftTime,
} from "./format";

export const metadata: Metadata = { title: "My attendance" };

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

const ATTENDANCE_BADGES: Record<string, BadgeVariant> = {
  present: "default",
  late: "destructive",
  absent: "destructive",
  unauthorised_absence: "destructive",
  suspended: "destructive",
  exception: "destructive",
  partial: "secondary",
  on_leave: "secondary",
  sick: "secondary",
  remote: "secondary",
  travel: "secondary",
  training: "secondary",
  authorised_absence: "secondary",
  missing_clock_in: "secondary",
  missing_clock_out: "secondary",
  public_holiday: "outline",
  rest_day: "outline",
};

const ABSENCE_BADGES: Record<string, BadgeVariant> = {
  detected: "destructive",
  awaiting_explanation: "destructive",
  unauthorised: "destructive",
  explained: "secondary",
  manager_review: "secondary",
  hr_review: "secondary",
  unresolved: "outline",
};

const SWAP_BADGES: Record<string, BadgeVariant> = {
  pending: "secondary",
  accepted: "default",
  approved: "default",
  rejected: "destructive",
  cancelled: "outline",
};

const OVERTIME_BADGES: Record<string, BadgeVariant> = {
  pending: "secondary",
  approved: "default",
  rejected: "destructive",
  cancelled: "outline",
};

const CLOCK_KIND_LABELS: Record<string, string> = {
  in: "Clocked in",
  out: "Clocked out",
  break_start: "Break started",
  break_end: "Break ended",
};

/** Absence statuses the employee can still explain. */
const EXPLAINABLE_STATUSES = new Set([
  "detected",
  "awaiting_explanation",
  "unresolved",
]);

function localDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "YYYY-MM" shifted by delta months. */
function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  const d = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Today's raw events → which clock buttons make sense next. */
function deriveClockState(events: { kind: string }[]): ClockState {
  let state: ClockState = "none";
  for (const event of events) {
    if (event.kind === "in") state = "working";
    else if (event.kind === "break_start" && state === "working") state = "break";
    else if (event.kind === "break_end" && state === "break") state = "working";
    else if (event.kind === "out" && (state === "working" || state === "break"))
      state = "done";
  }
  return state;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [ctx, params] = await Promise.all([getAccessContext(), searchParams]);
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader
          title="My attendance"
          description="Clock in and out, review your timesheet, shifts, absences, and overtime."
        />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account. Contact HR."
        />
      </div>
    );
  }

  const canSelfClock = ctx.permissions.has(PERMISSIONS.ATTENDANCE_SELF);
  const canRequestOvertime = ctx.permissions.has(PERMISSIONS.OVERTIME_REQUEST);

  const now = new Date();
  const todayStr = localDateString(now);
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const horizon = new Date(dayStart);
  horizon.setDate(horizon.getDate() + 13);
  const horizonStr = localDateString(horizon);

  const currentMonth = todayStr.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "")
    ? (params.month as string)
    : currentMonth;
  const monthStart = `${month}-01`;
  const monthEnd = `${shiftMonth(month, 1)}-01`;

  const [
    { data: employee },
    { data: todayEvents },
    { data: todayRecord },
    { data: records },
    { data: shifts },
    { data: incomingSwaps },
    { data: outgoingSwaps },
    { data: absences },
    { data: toil },
    { data: overtimeRequests },
    { data: medicalCategory },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .maybeSingle(),
    supabase
      .from("raw_clock_events")
      .select("id, kind, event_time")
      .eq("employee_id", employeeId)
      .gte("event_time", dayStart.toISOString())
      .lt("event_time", dayEnd.toISOString())
      .order("event_time"),
    supabase
      .from("attendance_records")
      .select("worked_minutes, break_minutes")
      .eq("employee_id", employeeId)
      .eq("work_date", todayStr)
      .maybeSingle(),
    supabase
      .from("attendance_records")
      .select(
        "id, work_date, clock_in, clock_out, worked_minutes, overtime_minutes, late_minutes, early_minutes, status, correction_status, shift_templates(code, name)",
      )
      .eq("employee_id", employeeId)
      .gte("work_date", monthStart)
      .lt("work_date", monthEnd)
      .order("work_date", { ascending: false }),
    supabase
      .from("roster_assignments")
      .select(
        "id, work_date, shift_template_id, shift_templates(code, name, start_time, end_time), rosters!inner(status)",
      )
      .eq("employee_id", employeeId)
      .eq("status", "assigned")
      .eq("rosters.status", "published")
      .gte("work_date", todayStr)
      .lte("work_date", horizonStr)
      .order("work_date"),
    supabase
      .from("shift_swap_requests")
      .select(
        "id, reason, created_at, assignment:roster_assignments!shift_swap_requests_assignment_id_fkey(work_date, shift_templates(code, name, start_time, end_time)), requester:employees!shift_swap_requests_requested_by_employee_fkey(first_name, surname, preferred_name)",
      )
      .eq("target_employee", employeeId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("shift_swap_requests")
      .select(
        "id, status, created_at, assignment:roster_assignments!shift_swap_requests_assignment_id_fkey(work_date, shift_templates(code, name)), target:employees!shift_swap_requests_target_employee_fkey(first_name, surname, preferred_name)",
      )
      .eq("requested_by_employee", employeeId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("absence_records")
      .select("id, absence_date, status, category, manager_comment, hr_comment")
      .eq("employee_id", employeeId)
      .not("status", "in", "(authorised,leave_converted,attendance_corrected)")
      .order("absence_date", { ascending: false })
      .limit(20),
    supabase.rpc("toil_balance", { p_employee: employeeId }),
    supabase
      .from("overtime_requests")
      .select(
        "id, work_date, planned_minutes, status, decision_note, created_at, overtime_types(name)",
      )
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("document_categories")
      .select("id")
      .eq("key", "medical_certificate")
      .maybeSingle(),
  ]);

  if (!employee) {
    return (
      <div>
        <PageHeader title="My attendance" />
        <EmptyState
          title="No employee record"
          description="Your employee record could not be loaded. Contact HR."
        />
      </div>
    );
  }

  const [{ data: overtimeTypes }, { data: colleagues }] = await Promise.all([
    supabase
      .from("overtime_types")
      .select("id, name")
      .eq("company_id", employee.company_id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name")
      .eq("company_id", employee.company_id)
      .eq("record_status", "active")
      .neq("id", employeeId)
      .order("first_name")
      .order("surname"),
  ]);

  const events = todayEvents ?? [];
  const clockState = deriveClockState(events);
  const firstIn = events.find((e) => e.kind === "in") ?? null;
  const lastOut = [...events].reverse().find((e) => e.kind === "out") ?? null;
  const breakCount = events.filter((e) => e.kind === "break_start").length;

  const monthRecords = records ?? [];
  const workedTotal = monthRecords.reduce(
    (sum, r) => sum + (r.worked_minutes ?? 0),
    0,
  );
  const overtimeTotal = monthRecords.reduce(
    (sum, r) => sum + (r.overtime_minutes ?? 0),
    0,
  );
  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);

  const colleagueOptions = (colleagues ?? []).map((c) => ({
    id: c.id,
    name: employeeDisplayName(c),
  }));
  const overtimeTypeOptions = (overtimeTypes ?? []).map((t) => ({
    id: t.id,
    name: t.name,
  }));

  const cancellableSwaps = (outgoingSwaps ?? []).filter(
    (s) => s.status === "pending" || s.status === "accepted",
  );
  const toilHours = Number(toil ?? 0);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="My attendance"
        description="Clock in and out, review your timesheet, shifts, absences, and overtime."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Clock card */}
        <Card>
          <CardHeader>
            <CardTitle>Clock</CardTitle>
            <CardDescription>
              {formatWeekday(todayStr)} {formatDate(todayStr)}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {canSelfClock ? (
              <ClockButtons state={clockState} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Self clocking is not enabled for your account. Your attendance
                is recorded by your supervisor or a clocking device.
              </p>
            )}
            {clockState === "done" ? (
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-medium">Day complete</p>
                <p className="mt-0.5 text-muted-foreground">
                  In {formatTime(firstIn?.event_time)} · Out{" "}
                  {formatTime(lastOut?.event_time)}
                  {breakCount > 0
                    ? ` · ${breakCount} break${breakCount === 1 ? "" : "s"}`
                    : ""}
                  {todayRecord && todayRecord.worked_minutes > 0
                    ? ` · ${formatMinutes(todayRecord.worked_minutes)} worked`
                    : ""}
                </p>
              </div>
            ) : null}
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                Today
              </h3>
              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No clock events yet today.
                </p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {events.map((event) => (
                    <li key={event.id} className="flex justify-between gap-2">
                      <span>{CLOCK_KIND_LABELS[event.kind] ?? event.kind}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatTime(event.event_time)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Overtime & TOIL card */}
        <Card>
          <CardHeader>
            <CardTitle>Overtime &amp; time off in lieu</CardTitle>
            <CardDescription>
              Your TOIL balance and overtime requests.
            </CardDescription>
            {canRequestOvertime && overtimeTypeOptions.length > 0 ? (
              <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
                <SubmitOvertimeDialog
                  employeeId={employee.id}
                  types={overtimeTypeOptions}
                />
              </div>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">
                Time off in lieu balance
              </p>
              <p className="text-2xl font-semibold tabular-nums">
                {toilHours.toFixed(1)} h
              </p>
            </div>
            {canRequestOvertime && overtimeTypeOptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No overtime types are configured for your company yet.
              </p>
            ) : null}
            {(overtimeRequests ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No overtime requests yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(overtimeRequests ?? []).map((request) => (
                      <TableRow key={request.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(request.work_date)}
                        </TableCell>
                        <TableCell>
                          {request.overtime_types?.name ?? "—"}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatMinutes(request.planned_minutes)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                OVERTIME_BADGES[request.status] ?? "secondary"
                              }
                            >
                              {humanise(request.status)}
                            </Badge>
                            {request.decision_note ? (
                              <span className="max-w-40 truncate text-xs text-muted-foreground">
                                {request.decision_note}
                              </span>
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
      </div>

      {/* Timesheet */}
      <Card>
        <CardHeader>
          <CardTitle>Timesheet</CardTitle>
          <CardDescription>
            {monthRecords.length === 0
              ? monthLabel(month)
              : `${monthLabel(month)} · ${monthRecords.length} day${
                  monthRecords.length === 1 ? "" : "s"
                } · ${formatMinutes(workedTotal)} worked${
                  overtimeTotal > 0
                    ? ` · ${formatMinutes(overtimeTotal)} overtime`
                    : ""
                }`}
          </CardDescription>
          <div className="col-start-2 row-span-2 row-start-1 flex items-center gap-1 self-start justify-self-end">
            <Button asChild variant="outline" size="icon" aria-label="Previous month">
              <Link href={`/attendance?month=${prevMonth}`}>
                <ChevronLeft className="size-4" aria-hidden />
              </Link>
            </Button>
            {month !== currentMonth ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/attendance">This month</Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="icon" aria-label="Next month">
              <Link href={`/attendance?month=${nextMonth}`}>
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {monthRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No attendance records for {monthLabel(month)}.
            </p>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="grid gap-3 md:hidden">
                {monthRecords.map((record) => (
                  <div key={record.id} className="rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {formatWeekday(record.work_date)}{" "}
                        {formatDate(record.work_date)}
                      </span>
                      <Badge
                        variant={ATTENDANCE_BADGES[record.status] ?? "secondary"}
                      >
                        {humanise(record.status)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {record.shift_templates
                        ? `${record.shift_templates.code} · `
                        : ""}
                      {formatTime(record.clock_in)} –{" "}
                      {formatTime(record.clock_out)} ·{" "}
                      {formatMinutes(record.worked_minutes)} worked
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {record.late_minutes > 0 ? (
                        <Badge variant="destructive">
                          Late {record.late_minutes}m
                        </Badge>
                      ) : null}
                      {record.early_minutes > 0 ? (
                        <Badge variant="secondary">
                          Early out {record.early_minutes}m
                        </Badge>
                      ) : null}
                      {record.overtime_minutes > 0 ? (
                        <Badge variant="outline">
                          OT {formatMinutes(record.overtime_minutes)}
                        </Badge>
                      ) : null}
                      {record.correction_status === "pending" ? (
                        <Badge variant="outline">Correction pending</Badge>
                      ) : null}
                    </div>
                    {record.correction_status !== "pending" ? (
                      <div className="mt-1">
                        <RequestCorrectionDialog
                          record={{
                            id: record.id,
                            dateLabel: formatDate(record.work_date),
                            clockIn: record.clock_in,
                            clockOut: record.clock_out,
                            status: record.status,
                          }}
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-lg border md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>In</TableHead>
                      <TableHead>Out</TableHead>
                      <TableHead>Worked</TableHead>
                      <TableHead>Flags</TableHead>
                      <TableHead>OT</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-px" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {monthRecords.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatWeekday(record.work_date)}{" "}
                          {formatDate(record.work_date)}
                        </TableCell>
                        <TableCell
                          className="whitespace-nowrap"
                          title={record.shift_templates?.name ?? undefined}
                        >
                          {record.shift_templates?.code ?? "—"}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatTime(record.clock_in)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatTime(record.clock_out)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatMinutes(record.worked_minutes)}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {record.late_minutes > 0 ? (
                              <Badge variant="destructive">
                                Late {record.late_minutes}m
                              </Badge>
                            ) : null}
                            {record.early_minutes > 0 ? (
                              <Badge variant="secondary">
                                Early {record.early_minutes}m
                              </Badge>
                            ) : null}
                            {record.late_minutes === 0 &&
                            record.early_minutes === 0
                              ? "—"
                              : null}
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatMinutes(record.overtime_minutes)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={
                                ATTENDANCE_BADGES[record.status] ?? "secondary"
                              }
                            >
                              {humanise(record.status)}
                            </Badge>
                            {record.correction_status === "pending" ? (
                              <Badge variant="outline">Correction pending</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {record.correction_status !== "pending" ? (
                            <RequestCorrectionDialog
                              record={{
                                id: record.id,
                                dateLabel: formatDate(record.work_date),
                                clockIn: record.clock_in,
                                clockOut: record.clock_out,
                                status: record.status,
                              }}
                            />
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* My shifts */}
        <Card>
          <CardHeader>
            <CardTitle>My shifts</CardTitle>
            <CardDescription>
              Your published roster for the next 14 days.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {(shifts ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No shifts assigned in the next 14 days.
              </p>
            ) : (
              <ul className="grid gap-2">
                {(shifts ?? []).map((assignment) => {
                  const template = assignment.shift_templates;
                  return (
                    <li
                      key={assignment.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">
                            {formatWeekday(assignment.work_date)}{" "}
                            {formatDate(assignment.work_date)}
                          </span>
                          {template ? (
                            <Badge variant="secondary">{template.code}</Badge>
                          ) : (
                            <Badge variant="outline">Rest day</Badge>
                          )}
                        </div>
                        {template ? (
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {template.name} · {shiftTime(template.start_time)}–
                            {shiftTime(template.end_time)}
                          </p>
                        ) : null}
                      </div>
                      {template ? (
                        <div className="shrink-0">
                          <RequestSwapDialog
                            assignmentId={assignment.id}
                            dateLabel={formatDate(assignment.work_date)}
                            shiftLabel={`${template.code} · ${template.name}`}
                            colleagues={colleagueOptions}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {(incomingSwaps ?? []).length > 0 ? (
              <div className="grid gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  Swaps waiting for your answer
                </h3>
                <ul className="grid gap-2">
                  {(incomingSwaps ?? []).map((swap) => (
                    <li
                      key={swap.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm">
                          <span className="font-medium">
                            {swap.requester
                              ? employeeDisplayName(swap.requester)
                              : "A colleague"}
                          </span>{" "}
                          offers you{" "}
                          {swap.assignment?.shift_templates
                            ? `${swap.assignment.shift_templates.code} (${shiftTime(
                                swap.assignment.shift_templates.start_time,
                              )}–${shiftTime(
                                swap.assignment.shift_templates.end_time,
                              )})`
                            : "a shift"}{" "}
                          on {formatDate(swap.assignment?.work_date)}
                        </p>
                        {swap.reason ? (
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {swap.reason}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0">
                        <SwapActionButton swapId={swap.id} action="accept" />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {(outgoingSwaps ?? []).length > 0 ? (
              <div className="grid gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  My swap requests
                </h3>
                <ul className="grid gap-2">
                  {(outgoingSwaps ?? []).map((swap) => (
                    <li
                      key={swap.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm">
                            {swap.assignment?.shift_templates?.code ?? "Shift"}{" "}
                            on {formatDate(swap.assignment?.work_date)} →{" "}
                            {swap.target
                              ? employeeDisplayName(swap.target)
                              : "colleague"}
                          </span>
                          <Badge
                            variant={SWAP_BADGES[swap.status] ?? "secondary"}
                          >
                            {humanise(swap.status)}
                          </Badge>
                        </div>
                      </div>
                      {cancellableSwaps.some((s) => s.id === swap.id) ? (
                        <div className="shrink-0">
                          <SwapActionButton swapId={swap.id} action="cancel" />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Absences */}
        <Card>
          <CardHeader>
            <CardTitle>Absences</CardTitle>
            <CardDescription>
              Days that need an explanation or are still under review.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(absences ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing needs your attention.
              </p>
            ) : (
              <ul className="grid gap-2">
                {(absences ?? []).map((absence) => (
                  <li key={absence.id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">
                        {formatDate(absence.absence_date)}
                      </span>
                      <Badge
                        variant={ABSENCE_BADGES[absence.status] ?? "secondary"}
                      >
                        {humanise(absence.status)}
                      </Badge>
                      {absence.category !== "uncategorised" ? (
                        <Badge variant="outline">
                          {humanise(absence.category)}
                        </Badge>
                      ) : null}
                    </div>
                    {absence.manager_comment ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        Manager: {absence.manager_comment}
                      </p>
                    ) : null}
                    {absence.hr_comment ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        HR: {absence.hr_comment}
                      </p>
                    ) : null}
                    {EXPLAINABLE_STATUSES.has(absence.status) ? (
                      <div className="mt-2">
                        <ExplainAbsenceDialog
                          absenceId={absence.id}
                          dateLabel={formatDate(absence.absence_date)}
                          employeeId={employee.id}
                          medicalCategoryId={medicalCategory?.id ?? null}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
