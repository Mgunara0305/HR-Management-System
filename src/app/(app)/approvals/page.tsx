import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import {
  formatDate,
  formatDateTime,
  humanise,
} from "@/domains/employees/format";
import type { Json } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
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
  CancellationReviewDialog,
  CorrectionReviewDialog,
  LeaveReviewDialog,
  OvertimeReviewDialog,
  SwapReviewDialog,
} from "./approval-dialogs";

export const metadata: Metadata = { title: "Approvals" };

const TABS = [
  { key: "leave", label: "Leave" },
  { key: "cancellations", label: "Cancellations" },
  { key: "corrections", label: "Corrections" },
  { key: "overtime", label: "Overtime" },
  { key: "swaps", label: "Swaps" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const APPROVAL_PERMISSIONS = [
  PERMISSIONS.LEAVE_APPROVE,
  PERMISSIONS.LEAVE_ADMIN,
  PERMISSIONS.ATTENDANCE_ADMIN,
  PERMISSIONS.OVERTIME_APPROVE,
  PERMISSIONS.OVERTIME_ADMIN,
];

// Display helpers ------------------------------------------------------------

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function toRecord(value: Json | null): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** "12–14 Aug 2026", collapsing shared month/year (en-GB). */
function formatRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const full: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
  };
  if (startIso === endIso) return start.toLocaleDateString("en-GB", full);
  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth()
  ) {
    return `${start.toLocaleDateString("en-GB", { day: "numeric" })}–${end.toLocaleDateString("en-GB", full)}`;
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("en-GB", full)}`;
  }
  return `${start.toLocaleDateString("en-GB", full)} – ${end.toLocaleDateString("en-GB", full)}`;
}

function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

function leaveAmountLabel(request: {
  total_chargeable: number;
  unit: string;
  hours: number | null;
}): string {
  const days = Number(request.total_chargeable);
  const dayText = `${days} ${days === 1 ? "day" : "days"}`;
  if (request.unit === "hours" && request.hours !== null) {
    return `${Number(request.hours)} h (${dayText})`;
  }
  return dayText;
}

function correctionValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "clock_in" || key === "clock_out") {
    return formatDateTime(String(value));
  }
  return humanise(String(value));
}

// Generic inbox rendering ------------------------------------------------------

interface InboxRow {
  id: string;
  employee: string;
  item: string;
  when: string;
  amount: string;
  reason: string | null;
  statusLabel: string;
  statusVariant: "default" | "secondary" | "destructive" | "outline";
  dialog: React.ReactNode;
}

function InboxSection({
  rows,
  itemHeader,
  amountHeader,
  emptyTitle,
  emptyDescription,
}: {
  rows: InboxRow[];
  itemHeader: string;
  amountHeader: string;
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employee</TableHead>
              <TableHead>{itemHeader}</TableHead>
              <TableHead>When</TableHead>
              <TableHead>{amountHeader}</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-20 text-right">Review</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">{row.employee}</TableCell>
                <TableCell>{row.item}</TableCell>
                <TableCell className="whitespace-nowrap">{row.when}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {row.amount}
                </TableCell>
                <TableCell className="max-w-48 truncate text-muted-foreground">
                  {row.reason ?? "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={row.statusVariant}>{row.statusLabel}</Badge>
                </TableCell>
                <TableCell className="text-right">{row.dialog}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className="grid gap-2 md:hidden">
        {rows.map((row) => (
          <div key={row.id} className="rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{row.employee}</span>
              <Badge variant={row.statusVariant}>{row.statusLabel}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {row.item} · {row.when} · {row.amount}
            </p>
            {row.reason ? (
              <p className="truncate text-sm text-muted-foreground">
                {row.reason}
              </p>
            ) : null}
            <div className="mt-3">{row.dialog}</div>
          </div>
        ))}
      </div>
    </>
  );
}

// Page -------------------------------------------------------------------------

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await getAccessContext();
  const canApprove = APPROVAL_PERMISSIONS.some((p) => ctx.permissions.has(p));

  if (!canApprove) {
    return (
      <div>
        <PageHeader
          title="Approvals"
          description="Review and decide the requests waiting on you."
        />
        <EmptyState
          title="No approval duties"
          description="Your account has no approval responsibilities. Items appear here when you manage a team or hold an approval role."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const tab: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : "leave";

  // RLS scopes each list to the caller: managers see their reports' items,
  // administrators see their companies.
  const [
    { data: leaveRequests },
    { data: cancellations },
    { data: corrections },
    { data: overtimeRequests },
    { data: swaps },
  ] = await Promise.all([
    supabase
      .from("leave_requests")
      .select("*")
      .in("status", ["pending", "pending_hr"])
      .order("submitted_at", { ascending: true })
      .limit(200),
    supabase
      .from("leave_cancellations")
      .select("*")
      .eq("status", "pending")
      .order("requested_at", { ascending: true })
      .limit(200),
    supabase
      .from("attendance_corrections")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("overtime_requests")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("shift_swap_requests")
      .select("*")
      .in("status", ["pending", "accepted"])
      .order("created_at", { ascending: true })
      .limit(200),
  ]);

  const leaveRows = leaveRequests ?? [];
  const cancellationRows = cancellations ?? [];
  const correctionRows = corrections ?? [];
  const overtimeRows = overtimeRequests ?? [];
  const swapRows = swaps ?? [];

  // Second-level context: the requests behind cancellations, the attendance
  // records behind corrections, and the roster assignments behind swaps.
  const cancellationRequestIds = [
    ...new Set(cancellationRows.map((c) => c.request_id)),
  ];
  const correctionRecordIds = [
    ...new Set(correctionRows.map((c) => c.record_id)),
  ];
  const swapAssignmentIds = [...new Set(swapRows.map((s) => s.assignment_id))];

  const [
    { data: cancelRequests },
    { data: attendanceRecords },
    { data: rosterAssignments },
  ] = await Promise.all([
    cancellationRequestIds.length > 0
      ? supabase
          .from("leave_requests")
          .select(
            "id, employee_id, leave_type_id, start_date, end_date, total_chargeable, unit, hours",
          )
          .in("id", cancellationRequestIds)
      : Promise.resolve({ data: [] }),
    correctionRecordIds.length > 0
      ? supabase
          .from("attendance_records")
          .select("id, employee_id, work_date")
          .in("id", correctionRecordIds)
      : Promise.resolve({ data: [] }),
    swapAssignmentIds.length > 0
      ? supabase
          .from("roster_assignments")
          .select("id, work_date, shift_template_id")
          .in("id", swapAssignmentIds)
      : Promise.resolve({ data: [] }),
  ]);

  const cancelRequestById = new Map(
    (cancelRequests ?? []).map((r) => [r.id, r]),
  );
  const attendanceById = new Map(
    (attendanceRecords ?? []).map((r) => [r.id, r]),
  );
  const assignmentById = new Map(
    (rosterAssignments ?? []).map((a) => [a.id, a]),
  );

  // Batch lookups for names: employees, leave types, overtime types, shifts.
  const employeeIds = [
    ...new Set([
      ...leaveRows.map((r) => r.employee_id),
      ...(cancelRequests ?? []).map((r) => r.employee_id),
      ...(attendanceRecords ?? []).map((r) => r.employee_id),
      ...overtimeRows.map((r) => r.employee_id),
      ...swapRows.flatMap((s) => [s.requested_by_employee, s.target_employee]),
    ]),
  ];
  const leaveTypeIds = [
    ...new Set([
      ...leaveRows.map((r) => r.leave_type_id),
      ...(cancelRequests ?? []).map((r) => r.leave_type_id),
    ]),
  ];
  const overtimeTypeIds = [
    ...new Set(overtimeRows.map((r) => r.overtime_type_id)),
  ];
  const shiftTemplateIds = [
    ...new Set(
      (rosterAssignments ?? [])
        .map((a) => a.shift_template_id)
        .filter((id): id is string => id !== null),
    ),
  ];

  const [
    { data: employees },
    { data: leaveTypes },
    { data: overtimeTypes },
    { data: shiftTemplates },
  ] = await Promise.all([
    employeeIds.length > 0
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, profile_id")
          .in("id", employeeIds)
      : Promise.resolve({ data: [] }),
    leaveTypeIds.length > 0
      ? supabase.from("leave_types").select("id, name").in("id", leaveTypeIds)
      : Promise.resolve({ data: [] }),
    overtimeTypeIds.length > 0
      ? supabase
          .from("overtime_types")
          .select("id, name, toil_convertible")
          .in("id", overtimeTypeIds)
      : Promise.resolve({ data: [] }),
    shiftTemplateIds.length > 0
      ? supabase
          .from("shift_templates")
          .select("id, name")
          .in("id", shiftTemplateIds)
      : Promise.resolve({ data: [] }),
  ]);

  const employeeById = new Map((employees ?? []).map((e) => [e.id, e]));
  const leaveTypeName = (id: string) =>
    (leaveTypes ?? []).find((t) => t.id === id)?.name ?? "Leave";
  const overtimeTypeById = new Map(
    (overtimeTypes ?? []).map((t) => [t.id, t]),
  );
  const shiftNameById = new Map((shiftTemplates ?? []).map((s) => [s.id, s.name]));

  const nameOf = (employeeId: string) => {
    const employee = employeeById.get(employeeId);
    return employee ? employeeDisplayName(employee) : "Unknown employee";
  };
  /** The inbox only lists other people's items — own requests are never decidable. */
  const isSelf = (employeeId: string) =>
    employeeById.get(employeeId)?.profile_id === ctx.userId;

  // Tab row models ------------------------------------------------------------

  const leaveInbox: InboxRow[] = leaveRows
    .filter((r) => !isSelf(r.employee_id))
    .map((r) => {
      const halves =
        [
          r.start_half === "pm" ? "Starts at midday" : null,
          r.end_half === "am" ? "Ends at midday" : null,
        ]
          .filter(Boolean)
          .join(" · ") || null;
      return {
        id: r.id,
        employee: nameOf(r.employee_id),
        item: leaveTypeName(r.leave_type_id),
        when: formatRange(r.start_date, r.end_date),
        amount: leaveAmountLabel(r),
        reason: r.reason,
        statusLabel: r.status === "pending_hr" ? "HR stage" : "Pending",
        statusVariant: r.status === "pending_hr" ? "outline" : "secondary",
        dialog: (
          <LeaveReviewDialog
            request={{
              id: r.id,
              status: r.status,
              employeeName: nameOf(r.employee_id),
              typeName: leaveTypeName(r.leave_type_id),
              rangeLabel: formatRange(r.start_date, r.end_date),
              amountLabel: leaveAmountLabel(r),
              halvesLabel: halves,
              reason: r.reason,
              submittedLabel: formatDate(r.submitted_at),
            }}
          />
        ),
      };
    });

  const cancellationInbox: InboxRow[] = cancellationRows
    .map((c): InboxRow | null => {
      const request = cancelRequestById.get(c.request_id);
      if (!request || isSelf(request.employee_id)) return null;
      return {
        id: c.id,
        employee: nameOf(request.employee_id),
        item: leaveTypeName(request.leave_type_id),
        when: formatRange(request.start_date, request.end_date),
        amount: leaveAmountLabel(request),
        reason: c.reason,
        statusLabel: "Pending",
        statusVariant: "secondary" as const,
        dialog: (
          <CancellationReviewDialog
            cancellation={{
              id: c.id,
              employeeName: nameOf(request.employee_id),
              typeName: leaveTypeName(request.leave_type_id),
              rangeLabel: formatRange(request.start_date, request.end_date),
              amountLabel: leaveAmountLabel(request),
              cancelReason: c.reason,
              requestedLabel: formatDate(c.requested_at),
            }}
          />
        ),
      };
    })
    .filter((row): row is InboxRow => row !== null);

  const correctionInbox: InboxRow[] = correctionRows
    .map((c): InboxRow | null => {
      const record = attendanceById.get(c.record_id);
      if (!record || isSelf(record.employee_id)) return null;
      const original = toRecord(c.original);
      const requested = toRecord(c.requested);
      const changes = Object.keys(requested).map((key) => ({
        field: capitalise(humanise(key)),
        from: correctionValue(key, original[key]),
        to: correctionValue(key, requested[key]),
      }));
      return {
        id: c.id,
        employee: nameOf(record.employee_id),
        item: changes.map((change) => change.field).join(", ") || "Correction",
        when: formatDate(record.work_date),
        amount: `${changes.length} field${changes.length === 1 ? "" : "s"}`,
        reason: c.reason,
        statusLabel: "Pending",
        statusVariant: "secondary" as const,
        dialog: (
          <CorrectionReviewDialog
            correction={{
              id: c.id,
              employeeName: nameOf(record.employee_id),
              dateLabel: formatDate(record.work_date),
              changes,
              reason: c.reason,
              requestedLabel: formatDate(c.created_at),
            }}
          />
        ),
      };
    })
    .filter((row): row is InboxRow => row !== null);

  const overtimeInbox: InboxRow[] = overtimeRows
    .filter((r) => !isSelf(r.employee_id))
    .map((r) => {
      const type = overtimeTypeById.get(r.overtime_type_id);
      return {
        id: r.id,
        employee: nameOf(r.employee_id),
        item: type?.name ?? "Overtime",
        when: formatDate(r.work_date),
        amount: formatMinutes(r.planned_minutes),
        reason: r.reason,
        statusLabel: "Pending",
        statusVariant: "secondary" as const,
        dialog: (
          <OvertimeReviewDialog
            request={{
              id: r.id,
              employeeName: nameOf(r.employee_id),
              typeName: type?.name ?? "Overtime",
              dateLabel: formatDate(r.work_date),
              minutesLabel: formatMinutes(r.planned_minutes),
              reason: r.reason,
              toilConvertible: type?.toil_convertible ?? false,
            }}
          />
        ),
      };
    });

  const swapInbox: InboxRow[] = swapRows
    .filter(
      (s) => !isSelf(s.requested_by_employee) && !isSelf(s.target_employee),
    )
    .map((s) => {
      const assignment = assignmentById.get(s.assignment_id);
      const shiftLabel = assignment?.shift_template_id
        ? (shiftNameById.get(assignment.shift_template_id) ?? "Shift")
        : assignment
          ? "Rest day"
          : null;
      const ready = s.status === "accepted";
      return {
        id: s.id,
        employee: nameOf(s.requested_by_employee),
        item: `With ${nameOf(s.target_employee)}`,
        when: assignment ? formatDate(assignment.work_date) : "—",
        amount: shiftLabel ?? "—",
        reason: s.reason,
        statusLabel: ready ? "Ready to decide" : "Awaiting partner",
        statusVariant: ready ? ("default" as const) : ("outline" as const),
        dialog: (
          <SwapReviewDialog
            swap={{
              id: s.id,
              status: s.status,
              requesterName: nameOf(s.requested_by_employee),
              targetName: nameOf(s.target_employee),
              dateLabel: assignment ? formatDate(assignment.work_date) : "—",
              shiftLabel,
              reason: s.reason,
              createdLabel: formatDate(s.created_at),
            }}
          />
        ),
      };
    });

  const countByTab: Record<TabKey, number> = {
    leave: leaveInbox.length,
    cancellations: cancellationInbox.length,
    corrections: correctionInbox.length,
    overtime: overtimeInbox.length,
    swaps: swapInbox.length,
  };

  return (
    <div>
      <PageHeader
        title="Approvals"
        description="Review and decide the leave, attendance, overtime, and shift requests waiting on you."
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/approvals${t.key === "leave" ? "" : `?tab=${t.key}`}`}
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

      {tab === "leave" ? (
        <InboxSection
          rows={leaveInbox}
          itemHeader="Leave type"
          amountHeader="Days"
          emptyTitle="No leave requests waiting"
          emptyDescription="Pending leave requests from your reports appear here as soon as they are submitted."
        />
      ) : null}
      {tab === "cancellations" ? (
        <InboxSection
          rows={cancellationInbox}
          itemHeader="Leave type"
          amountHeader="Days"
          emptyTitle="No cancellations waiting"
          emptyDescription="Requests to cancel approved leave appear here for a decision."
        />
      ) : null}
      {tab === "corrections" ? (
        <InboxSection
          rows={correctionInbox}
          itemHeader="Requested change"
          amountHeader="Changes"
          emptyTitle="No corrections waiting"
          emptyDescription="Attendance correction requests appear here for a decision. Approvals update the day's record; the raw clock events are never altered."
        />
      ) : null}
      {tab === "overtime" ? (
        <InboxSection
          rows={overtimeInbox}
          itemHeader="Overtime type"
          amountHeader="Planned"
          emptyTitle="No overtime waiting"
          emptyDescription="Overtime requests from your reports appear here. Approvals can optionally convert to time off in lieu."
        />
      ) : null}
      {tab === "swaps" ? (
        <InboxSection
          rows={swapInbox}
          itemHeader="Swap partner"
          amountHeader="Shift"
          emptyTitle="No shift swaps waiting"
          emptyDescription="Shift swaps appear here once raised; they become decidable after the swap partner accepts."
        />
      ) : null}
    </div>
  );
}
