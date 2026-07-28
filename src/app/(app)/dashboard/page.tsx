import type { Metadata } from "next";
import Link from "next/link";
import {
  AlarmClock,
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileQuestion,
  FileWarning,
  FolderTree,
  Hourglass,
  Landmark,
  Network,
  Plane,
  Timer,
  TimerOff,
  UserCheck,
  UserPlus,
  UserRound,
  UsersRound,
  UserX,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { fetchVacantPositions } from "@/domains/employees/org-queries";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDate(d);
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

interface CoreHrData {
  activeEmployees: number;
  newHires90d: number;
  contractsExpiring60d: number;
  probationEnding30d: number;
  onLeave: number;
  suspended: number;
  vacantPositions: number;
  pendingChangeRequests: number | null;
  incompleteProfiles: number;
  byDepartment: { key: string; label: string; count: number }[];
  byType: { key: string; label: string; count: number }[];
  movements: {
    id: string;
    employeeId: string;
    employeeName: string;
    changeType: string;
    effectiveDate: string;
  }[];
}

/** Live, RLS-scoped Core HR figures for the active company. */
async function loadCoreHr(
  companyId: string,
  canApproveChanges: boolean,
): Promise<CoreHrData> {
  const supabase = await getServerSupabase();
  const today = isoDate(new Date());
  const hireCutoff = daysFromNow(-90);

  const [
    employeesRes,
    assignmentsRes,
    departmentsRes,
    contractsExpiringRes,
    probationRes,
    pendingChangesRes,
    vacancies,
    historyRes,
    incompleteRes,
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, employment_type, employment_status, original_hire_date")
      .eq("company_id", companyId)
      .eq("record_status", "active"),
    supabase
      .from("employee_assignments")
      .select("employee_id, department_id")
      .eq("company_id", companyId)
      .eq("assignment_type", "primary")
      .is("effective_to", null),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", companyId),
    supabase
      .from("employee_contracts")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("status", "active")
      .not("end_date", "is", null)
      .gte("end_date", today)
      .lte("end_date", daysFromNow(60)),
    supabase
      .from("employee_contracts")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("status", "active")
      .not("probation_end", "is", null)
      .gte("probation_end", today)
      .lte("probation_end", daysFromNow(30)),
    canApproveChanges
      ? supabase
          .from("employee_change_requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("status", "pending")
      : Promise.resolve({ count: null }),
    fetchVacantPositions(companyId),
    supabase
      .from("employee_history")
      .select("id, employee_id, change_type, effective_date")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("employee_profile_completion")
      .select("employee_id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .lt("completion_percent", 60),
  ]);

  const employees = employeesRes.data ?? [];
  const activeIds = new Set(employees.map((e) => e.id));
  const departmentNames = new Map(
    (departmentsRes.data ?? []).map((d) => [d.id, d.name]),
  );

  // Breakdown: employees by department (via open primary assignments).
  const deptCounts = new Map<string, number>();
  let unassigned = employees.length;
  for (const a of assignmentsRes.data ?? []) {
    if (!activeIds.has(a.employee_id)) continue;
    unassigned -= 1;
    const key = a.department_id ?? "none";
    deptCounts.set(key, (deptCounts.get(key) ?? 0) + 1);
  }
  const byDepartment = [...deptCounts.entries()]
    .map(([key, count]) => ({
      key,
      label:
        key === "none" ? "No department" : (departmentNames.get(key) ?? "—"),
      count,
    }))
    .sort((a, b) => b.count - a.count);
  if (unassigned > 0) {
    byDepartment.push({
      key: "unassigned",
      label: "No assignment",
      count: unassigned,
    });
  }

  // Breakdown: employees by employment type.
  const typeCounts = new Map<string, number>();
  for (const e of employees) {
    typeCounts.set(e.employment_type, (typeCounts.get(e.employment_type) ?? 0) + 1);
  }
  const byType = [...typeCounts.entries()]
    .map(([key, count]) => ({ key, label: humanise(key), count }))
    .sort((a, b) => b.count - a.count);

  // Recent movements with employee names (second RLS-checked read; history
  // may reference employees outside the active set, e.g. archived).
  const history = historyRes.data ?? [];
  const historyEmployeeIds = [...new Set(history.map((h) => h.employee_id))];
  const names = new Map<string, string>();
  if (historyEmployeeIds.length > 0) {
    const { data: historyEmployees } = await supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name")
      .in("id", historyEmployeeIds);
    for (const e of historyEmployees ?? []) {
      names.set(e.id, employeeDisplayName(e));
    }
  }

  return {
    activeEmployees: employees.length,
    newHires90d: employees.filter(
      (e) => e.original_hire_date && e.original_hire_date >= hireCutoff,
    ).length,
    contractsExpiring60d: contractsExpiringRes.count ?? 0,
    probationEnding30d: probationRes.count ?? 0,
    onLeave: employees.filter((e) => e.employment_status === "on_leave").length,
    suspended: employees.filter((e) => e.employment_status === "suspended")
      .length,
    vacantPositions: vacancies.length,
    pendingChangeRequests: canApproveChanges
      ? (pendingChangesRes.count ?? 0)
      : null,
    incompleteProfiles: incompleteRes.count ?? 0,
    byDepartment,
    byType,
    movements: history.map((h) => ({
      id: h.id,
      employeeId: h.employee_id,
      employeeName: names.get(h.employee_id) ?? "Employee",
      changeType: humanise(h.change_type),
      effectiveDate: h.effective_date,
    })),
  };
}

interface TimeTodayData {
  presentToday: number;
  lateToday: number;
  absentToday: number;
  onLeaveToday: number;
  missingClockOutsYesterday: number;
  unexplainedAbsences: number;
  pendingLeaveApprovals: number | null;
  approvedOtMinutesThisMonth: number;
}

/**
 * Live "Time & leave today" figures for the active company (Phase 3).
 * All reads are RLS-scoped; users without company-wide attendance/leave
 * read simply see their visible slice.
 */
async function loadTimeToday(
  companyId: string,
  canSeeLeaveApprovals: boolean,
): Promise<TimeTodayData> {
  const supabase = await getServerSupabase();
  const today = isoDate(new Date());
  const yesterday = daysFromNow(-1);
  const monthStart = `${today.slice(0, 8)}01`;

  const [
    presentRes,
    lateRes,
    absentRes,
    onLeaveAttendanceRes,
    leaveRequestsTodayRes,
    missingClockOutRes,
    unexplainedRes,
    pendingLeaveRes,
    approvedOtRes,
  ] = await Promise.all([
    supabase
      .from("attendance_records")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("work_date", today)
      .eq("status", "present"),
    supabase
      .from("attendance_records")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("work_date", today)
      .eq("status", "late"),
    supabase
      .from("attendance_records")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("work_date", today)
      .in("status", ["absent", "unauthorised_absence"]),
    supabase
      .from("attendance_records")
      .select("employee_id")
      .eq("company_id", companyId)
      .eq("work_date", today)
      .eq("status", "on_leave")
      .limit(500),
    supabase
      .from("leave_requests")
      .select("id, employee_id")
      .eq("company_id", companyId)
      .eq("status", "approved")
      .lte("start_date", today)
      .gte("end_date", today)
      .limit(500),
    supabase
      .from("attendance_records")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("work_date", yesterday)
      .eq("status", "missing_clock_out"),
    supabase
      .from("absence_records")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .in("status", ["detected", "awaiting_explanation"]),
    canSeeLeaveApprovals
      ? supabase
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .in("status", ["pending", "pending_hr"])
      : Promise.resolve({ count: null }),
    supabase
      .from("overtime_records")
      .select("minutes")
      .eq("company_id", companyId)
      .eq("status", "approved")
      .gte("work_date", monthStart)
      .lte("work_date", today)
      .limit(500),
  ]);

  // On leave today: attendance says so, or an approved request covers today
  // with today actually chargeable.
  const onLeaveIds = new Set(
    (onLeaveAttendanceRes.data ?? []).map((r) => r.employee_id),
  );
  const coveringRequests = leaveRequestsTodayRes.data ?? [];
  if (coveringRequests.length > 0) {
    const employeeByRequest = new Map(
      coveringRequests.map((r) => [r.id, r.employee_id]),
    );
    const { data: chargeableDays } = await supabase
      .from("leave_request_days")
      .select("request_id")
      .in("request_id", [...employeeByRequest.keys()])
      .eq("day", today)
      .eq("chargeable", true)
      .limit(500);
    for (const d of chargeableDays ?? []) {
      const employeeId = employeeByRequest.get(d.request_id);
      if (employeeId) onLeaveIds.add(employeeId);
    }
  }

  return {
    presentToday: presentRes.count ?? 0,
    lateToday: lateRes.count ?? 0,
    absentToday: absentRes.count ?? 0,
    onLeaveToday: onLeaveIds.size,
    missingClockOutsYesterday: missingClockOutRes.count ?? 0,
    unexplainedAbsences: unexplainedRes.count ?? 0,
    pendingLeaveApprovals: canSeeLeaveApprovals
      ? (pendingLeaveRes.count ?? 0)
      : null,
    approvedOtMinutesThisMonth: (approvedOtRes.data ?? []).reduce(
      (sum, r) => sum + r.minutes,
      0,
    ),
  };
}

function StatCard({
  title,
  value,
  icon: Icon,
  href,
}: {
  title: string;
  value: number | string | null;
  icon: LucideIcon;
  href: string;
}) {
  return (
    <Link href={href} className="group">
      <Card className="transition-colors group-hover:border-primary/40">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {title}
          </CardTitle>
          <Icon className="size-4 text-muted-foreground" aria-hidden />
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold tabular-nums">{value}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

/** Horizontal bar breakdown rendered with plain divs — no chart libraries. */
function BarList({
  items,
  emptyMessage,
}: {
  items: { key: string; label: string; count: number }[];
  emptyMessage: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="grid gap-2.5">
      {items.map((item) => (
        <div key={item.key} className="grid gap-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">{item.label}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {item.count}
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div
              className="h-2 rounded-full bg-primary"
              style={{
                width: `${Math.max(2, Math.round((item.count / max) * 100))}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Core HR dashboard: live counts computed from the database for the active
 * company, RLS-scoped. Users without employee visibility keep the Phase 1
 * cards plus a link to their own profile.
 */
export default async function DashboardPage() {
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);
  const supabase = await getServerSupabase();

  const companyFilter = activeCompany?.id;
  const canReadEmployees = ctx.permissions.has(PERMISSIONS.EMPLOYEES_READ);
  const canApproveChanges = ctx.permissions.has(
    PERMISSIONS.EMPLOYEES_APPROVE_CHANGES,
  );

  const [branches, departments, users, notifications, coreHr] =
    await Promise.all([
      companyFilter
        ? supabase
            .from("branches")
            .select("id", { count: "exact", head: true })
            .eq("company_id", companyFilter)
            .eq("is_archived", false)
        : Promise.resolve({ count: 0 }),
      companyFilter
        ? supabase
            .from("departments")
            .select("id", { count: "exact", head: true })
            .eq("company_id", companyFilter)
            .eq("is_archived", false)
        : Promise.resolve({ count: 0 }),
      ctx.permissions.has(PERMISSIONS.USERS_READ)
        ? supabase
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("is_active", true)
        : Promise.resolve({ count: null }),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", ctx.userId)
        .eq("is_read", false),
      canReadEmployees && companyFilter
        ? loadCoreHr(companyFilter, canApproveChanges)
        : Promise.resolve(null),
    ]);

  // Phase 3: today's time & leave picture (RLS scopes what each viewer sees).
  const timeToday = companyFilter
    ? await loadTimeToday(
        companyFilter,
        ctx.permissions.has(PERMISSIONS.LEAVE_APPROVE) ||
          ctx.permissions.has(PERMISSIONS.LEAVE_ADMIN),
      )
    : null;

  const timeCards = timeToday
    ? [
        { title: "Present today", value: timeToday.presentToday, icon: UserCheck, href: "/attendance/admin" },
        { title: "Late today", value: timeToday.lateToday, icon: AlarmClock, href: "/attendance/admin" },
        { title: "Absent today", value: timeToday.absentToday, icon: UserX, href: "/attendance/admin" },
        { title: "On leave today", value: timeToday.onLeaveToday, icon: Plane, href: "/leave/calendar" },
        { title: "Missing clock-outs (yesterday)", value: timeToday.missingClockOutsYesterday, icon: TimerOff, href: "/attendance/admin" },
        { title: "Unexplained absences", value: timeToday.unexplainedAbsences, icon: FileQuestion, href: "/attendance/admin" },
        ...(timeToday.pendingLeaveApprovals !== null
          ? [{ title: "Pending leave approvals", value: timeToday.pendingLeaveApprovals, icon: ClipboardCheck, href: "/approvals" }]
          : []),
        { title: "Approved OT (this month)", value: `${Math.round(timeToday.approvedOtMinutesThisMonth / 60)}h`, icon: Timer, href: "/reports/time?report=overtime" },
      ]
    : [];

  const hrCards = coreHr
    ? [
        {
          title: "Active employees",
          value: coreHr.activeEmployees,
          icon: UsersRound,
          href: "/employees",
          show: true,
        },
        {
          title: "New hires (90 days)",
          value: coreHr.newHires90d,
          icon: UserPlus,
          href: "/employees?sort=hired",
          show: true,
        },
        {
          title: "Contracts expiring ≤60 days",
          value: coreHr.contractsExpiring60d,
          icon: FileWarning,
          href: "/employees?expiring=60",
          show: true,
        },
        {
          title: "Probation ending ≤30 days",
          value: coreHr.probationEnding30d,
          icon: Hourglass,
          href: "/employees?status=probation",
          show: true,
        },
        {
          title: "On leave",
          value: coreHr.onLeave,
          icon: Plane,
          href: "/employees?status=on_leave",
          show: true,
        },
        {
          title: "Suspended",
          value: coreHr.suspended,
          icon: UserX,
          href: "/employees?status=suspended",
          show: true,
        },
        {
          title: "Vacant positions",
          value: coreHr.vacantPositions,
          icon: Network,
          href: "/employees/org-chart",
          show: true,
        },
        {
          title: "Pending change requests",
          value: coreHr.pendingChangeRequests,
          icon: ClipboardList,
          href: "/employees/change-requests",
          show: coreHr.pendingChangeRequests !== null,
        },
        {
          title: "Incomplete profiles (<60%)",
          value: coreHr.incompleteProfiles,
          icon: CalendarClock,
          href: "/employees",
          show: true,
        },
      ].filter((c) => c.show)
    : [];

  const baseCards = [
    {
      title: "Companies you can access",
      value: ctx.companies.length,
      icon: Building2,
      href: "/organisation/companies",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Branches",
      value: branches.count ?? 0,
      icon: Landmark,
      href: "/organisation/branches",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Departments",
      value: departments.count ?? 0,
      icon: FolderTree,
      href: "/organisation/departments",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Active users",
      value: users.count,
      icon: UsersRound,
      href: "/admin/users",
      show:
        ctx.permissions.has(PERMISSIONS.USERS_READ) && users.count !== null,
    },
    {
      title: "Unread notifications",
      value: notifications.count ?? 0,
      icon: Bell,
      href: "/notifications",
      show: true,
    },
    {
      title: "My profile",
      value: "→",
      icon: UserRound,
      href: "/my/profile",
      show: !canReadEmployees,
    },
  ].filter((c) => c.show);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{ctx.profile.full_name ? `, ${ctx.profile.full_name}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground">
          {activeCompany
            ? `Active company: ${activeCompany.name}`
            : "No company is assigned to your account yet. Contact your administrator."}
        </p>
      </div>

      {timeCards.length > 0 ? (
        <div>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-muted-foreground">
            Time &amp; leave today
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {timeCards.map((card) => (
              <StatCard
                key={card.title}
                title={card.title}
                value={card.value}
                icon={card.icon}
                href={card.href}
              />
            ))}
          </div>
        </div>
      ) : null}

      {coreHr ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {hrCards.map((card) => (
              <StatCard
                key={card.title}
                title={card.title}
                value={card.value}
                icon={card.icon}
                href={card.href}
              />
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Employees by department
                </CardTitle>
                <CardDescription>
                  Open primary assignments of active employees.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <BarList
                  items={coreHr.byDepartment}
                  emptyMessage="No active employees yet."
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Employees by type</CardTitle>
                <CardDescription>
                  Active employees by employment type.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <BarList
                  items={coreHr.byType}
                  emptyMessage="No active employees yet."
                />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent movements</CardTitle>
              <CardDescription>
                The latest employee history entries for {activeCompany?.name}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {coreHr.movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Movements appear here as employee records change.
                </p>
              ) : (
                <ul className="grid gap-3">
                  {coreHr.movements.map((movement) => (
                    <li
                      key={movement.id}
                      className="flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/employees/${movement.employeeId}`}
                          className="text-sm font-medium hover:underline"
                        >
                          {movement.employeeName}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {movement.changeType}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDate(movement.effectiveDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {baseCards.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {baseCards.map((card) => (
            <StatCard
              key={card.title}
              title={card.title}
              value={card.value}
              icon={card.icon}
              href={card.href}
            />
          ))}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Implementation status</CardTitle>
          <CardDescription>
            Phase 1 (foundation) and Phase 2 (core HR) are active: organisation
            structure, users and access, audit, notifications, settings,
            employee records, the organisation chart, and change-request
            approvals. Leave, attendance, and payroll dashboards activate as
            their phases are implemented — see checklists/PROJECT_STATUS.md in
            the repository for the authoritative status.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
