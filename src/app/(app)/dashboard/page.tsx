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
  Info,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { DashboardCharts } from "@/components/charts/dashboard-charts";
import { CHART, decorativeHue, type ChartHue } from "@/lib/charts/palette";
import { ProfileRail } from "@/components/shell/profile-rail";
import { QuickActions } from "@/components/shell/quick-actions";
import { MonthCalendar } from "@/components/shell/month-calendar";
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
import { cn } from "@/lib/utils";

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
  metric,
  tone = "blue",
}: {
  title: string;
  value: number | string | null;
  icon: LucideIcon;
  href: string;
  /** Catalogue code. The tile links to its own definition below the fold. */
  metric?: string;
  /**
   * Which group this card belongs to. Direction v2 carries that in a solid
   * icon tile rather than in a tinted section background.
   *
   * Drawn from the validated chart hues rather than a second set of colours —
   * one vocabulary across the application, so teal means workforce whether it
   * is a tile or a bar in a chart.
   *
   * Decorative: the heading above the grid already says which group this is,
   * and the label says what the number counts. Nothing here is conveyed by
   * colour alone.
   */
  tone?: ChartHue;
}) {
  return (
    <Card className="relative transition-colors hover:border-primary/40">
      <Link href={href} className="group block p-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-xl"
            style={{ background: CHART[tone] }}
          >
            <Icon className="size-5 text-white" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-muted-foreground">
              {title}
            </p>
            <p className="mt-0.5 text-3xl font-semibold tabular-nums">{value}</p>
          </div>
        </div>
      </Link>
      {metric ? (
        // Anchored rather than hovered. A tooltip would hide the definition
        // from touch and from a keyboard, and the definition is the part that
        // makes the number mean anything.
        <a
          href={`#metric-${metric}`}
          aria-label={`What "${title}" counts`}
          className="absolute bottom-2 right-2 rounded-full p-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Info className="size-3.5" aria-hidden />
        </a>
      ) : null}
    </Card>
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

  const [branches, departments, users, notifications, coreHr, railEmployee] =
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
      // Whether the right-hand rail will render anything at all.
      //
      // Both `ProfileRail` and `MonthCalendar` are self-scoped and return null
      // when the viewer has no employee record — an IT administrator or an
      // external auditor has none. The grid below reserved a fixed 20rem
      // column for them regardless, so those users got 320px of dead space
      // down the side of the dashboard and no way to tell it was intentional.
      //
      // In the batch rather than awaited on its own: it is one cheap RPC and
      // it should not add a round trip to the critical path.
      supabase.rpc("current_employee_id"),
    ]);

  // The rail's contents are conditional, so the column that holds them has to
  // be too.
  const showRail = Boolean(railEmployee.data);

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
        { title: "Present today", value: timeToday.presentToday, icon: UserCheck, href: "/attendance/admin", metric: "present_today" },
        { title: "Late today", value: timeToday.lateToday, icon: AlarmClock, href: "/attendance/admin", metric: "late_today" },
        { title: "Absent today", value: timeToday.absentToday, icon: UserX, href: "/attendance/admin", metric: "absent_today" },
        { title: "On leave today", value: timeToday.onLeaveToday, icon: Plane, href: "/leave/calendar", metric: "on_leave_today" },
        { title: "Missing clock-outs (yesterday)", value: timeToday.missingClockOutsYesterday, icon: TimerOff, href: "/attendance/admin", metric: "missing_clock_outs" },
        { title: "Unexplained absences", value: timeToday.unexplainedAbsences, icon: FileQuestion, href: "/attendance/admin", metric: "unexplained_absences" },
        ...(timeToday.pendingLeaveApprovals !== null
          ? [{ title: "Pending leave approvals", value: timeToday.pendingLeaveApprovals, icon: ClipboardCheck, href: "/approvals", metric: "pending_leave_approvals" }]
          : []),
        { title: "Approved OT (this month)", value: `${Math.round(timeToday.approvedOtMinutesThisMonth / 60)}h`, icon: Timer, href: "/reports/time?report=overtime", metric: "approved_overtime_hours" },
      ]
    : [];

  const hrCards = coreHr
    ? [
        {
          title: "Active employees",
          value: coreHr.activeEmployees,
          icon: UsersRound,
          href: "/employees",
          metric: "headcount",
          show: true,
        },
        {
          title: "New hires (90 days)",
          value: coreHr.newHires90d,
          icon: UserPlus,
          href: "/employees?sort=hired",
          metric: "joiners",
          show: true,
        },
        {
          title: "Contracts expiring ≤60 days",
          value: coreHr.contractsExpiring60d,
          icon: FileWarning,
          href: "/employees?expiring=60",
          metric: "contracts_expiring",
          show: true,
        },
        {
          title: "Probation ending ≤30 days",
          value: coreHr.probationEnding30d,
          icon: Hourglass,
          href: "/employees?status=probation",
          metric: "probation_ending",
          show: true,
        },
        {
          title: "On leave",
          value: coreHr.onLeave,
          icon: Plane,
          href: "/employees?status=on_leave",
          metric: "employees_on_leave",
          show: true,
        },
        {
          title: "Suspended",
          value: coreHr.suspended,
          icon: UserX,
          href: "/employees?status=suspended",
          metric: "employees_suspended",
          show: true,
        },
        {
          title: "Vacant positions",
          value: coreHr.vacantPositions,
          icon: Network,
          href: "/employees/org-chart",
          metric: "vacant_positions",
          show: true,
        },
        {
          title: "Pending change requests",
          value: coreHr.pendingChangeRequests,
          icon: ClipboardList,
          href: "/employees/change-requests",
          metric: "pending_change_requests",
          show: coreHr.pendingChangeRequests !== null,
        },
        {
          title: "Incomplete profiles (<60%)",
          value: coreHr.incompleteProfiles,
          icon: CalendarClock,
          href: "/employees",
          metric: "incomplete_profiles",
          show: true,
        },
      ].filter((c) => c.show)
    : [];

  // Definitions for exactly the tiles this viewer can see. Fetching the whole
  // catalogue would list metrics for figures they are not shown, which is a
  // small disclosure and a large distraction.
  const shownCodes = [
    ...timeCards, ...hrCards,
  ]
    .map((c) => c.metric)
    .filter((c): c is string => Boolean(c));

  const baseCards = [
    {
      title: "Companies you can access",
      value: ctx.companies.length,
      icon: Building2,
      href: "/organisation/companies",
          metric: "accessible_companies",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Branches",
      value: branches.count ?? 0,
      icon: Landmark,
      href: "/organisation/branches",
          metric: "branch_count",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Departments",
      value: departments.count ?? 0,
      icon: FolderTree,
      href: "/organisation/departments",
          metric: "department_count",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Active users",
      value: users.count,
      icon: UsersRound,
      href: "/admin/users",
          metric: "active_users",
      show:
        ctx.permissions.has(PERMISSIONS.USERS_READ) && users.count !== null,
    },
    {
      title: "Unread notifications",
      value: notifications.count ?? 0,
      icon: Bell,
      href: "/notifications",
          metric: "unread_notifications",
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

  const allShownCodes = [
    ...shownCodes,
    ...baseCards.map((c) => c.metric).filter((c): c is string => Boolean(c)),
  ];

  const { data: metricRows } = allShownCodes.length
    ? await supabase
        .from("metric_definitions")
        .select("code, name, definition, method, unit, caveat")
        .in("code", allShownCodes)
        .eq("is_archived", false)
        .order("name")
    : { data: [] };
  const shownMetrics = metricRows ?? [];


  return (
    // Two columns from xl: content, then a fixed-width rail. Below that the
    // rail stacks underneath rather than squeezing the metric grids, which are
    // already four-up and have no room to give.
    //
    // `items-start` so the rail does not stretch to the height of the content —
    // otherwise a short card grows a long empty tail beside a full dashboard.
    //
    // The second column only exists when something will occupy it. It used to
    // be unconditional, and for anyone without an employee record — every
    // administrator — that reserved 320px beside the content and put nothing
    // in it.
    <div
      className={cn(
        "grid items-start gap-6",
        showRail && "xl:grid-cols-[minmax(0,1fr)_20rem]",
      )}
    >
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

        {/* Above the metrics: the numbers tell you what happened, these are
            what you came to do. No query of its own — the permission set is
            already loaded by the shell. */}
        <QuickActions permissions={ctx.permissions} />

      {timeCards.length > 0 ? (
        <div>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-muted-foreground">
            Time &amp; leave today
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {timeCards.map((card, i) => (
              <StatCard
                key={card.title}
                title={card.title}
                value={card.value}
                icon={card.icon}
                href={card.href}
                metric={card.metric}
                tone={decorativeHue(i)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {coreHr ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {hrCards.map((card, i) => (
              <StatCard
                key={card.title}
                title={card.title}
                value={card.value}
                icon={card.icon}
                href={card.href}
                metric={card.metric}
                tone={decorativeHue(i)}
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
          {baseCards.map((card, i) => (
            <StatCard
              key={card.title}
              title={card.title}
              value={card.value}
              icon={card.icon}
              href={card.href}
              metric={card.metric}
                tone={decorativeHue(i)}
            />
          ))}
        </div>
      ) : null}

      {shownMetrics.length > 0 ? (
        <section aria-labelledby="metric-definitions">
          <h2 id="metric-definitions" className="mb-1 text-lg font-semibold">
            What these figures mean
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Every tile above links here. A count is not self-explanatory —
            &ldquo;absent today&rdquo; means nothing until you know whether
            somebody on approved leave is included, or what happens to a person
            who has simply not arrived yet.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {shownMetrics.map((m) => (
              <Card key={m.code} id={`metric-${m.code}`} className="scroll-mt-20">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-baseline justify-between gap-2 text-base">
                    <span>{m.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {m.unit}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>{m.definition}</p>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">Method: </span>
                    {m.method}
                  </p>
                  {m.caveat ? (
                    <p className="rounded-md bg-muted p-2 text-muted-foreground">
                      <span className="font-medium text-foreground">
                        Read with care:{" "}
                      </span>
                      {m.caveat}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

        {/* Below the metric sections, and streamed separately — see the note in
            DashboardCharts. The cards do not wait for these. */}
        <DashboardCharts companyId={companyFilter ?? null} />
      </div>

      {/* The rail. Its own Suspense boundary lives inside ProfileRail, so the
          two extra queries it makes never hold up the metric cards — same
          reasoning as the charts. Sticky on tall viewports so it stays with
          you as the dashboard scrolls. */}
      {showRail ? (
        <aside className="grid gap-4 xl:sticky xl:top-20">
          <ProfileRail />
          <MonthCalendar />
        </aside>
      ) : null}
    </div>
  );
}
