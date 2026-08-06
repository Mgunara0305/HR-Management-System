import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  formatDate,
  planStatusStyle,
  plural,
  todayIso,
} from "@/domains/performance/format";
import {
  NewImprovementPlanDialog,
  type PlanEmployeeOption,
  type PlanReviewOption,
} from "./plan-forms";

export const metadata: Metadata = { title: "Improvement plans" };

export default async function ImprovementPlansPage() {
  // Plans are visible to the employee, their manager and HR. RLS decides who
  // sees which rows; a permission gate here would shut out the line manager
  // the database explicitly admits.
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.PERFORMANCE_MANAGE);
  const supabase = await getServerSupabase();

  const { data: plans } = await supabase
    .from("improvement_plans")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("start_date", { ascending: false });

  const planRows = plans ?? [];
  const planIds = planRows.map((plan) => plan.id);
  const employeeIds = [
    ...new Set([
      ...planRows.map((plan) => plan.employee_id),
      ...planRows
        .map((plan) => plan.manager_employee_id)
        .filter((value): value is string => value !== null),
    ]),
  ];

  const [{ data: objectives }, { data: checkins }, { data: employees }] =
    await Promise.all([
      planIds.length > 0
        ? supabase
            .from("improvement_plan_objectives")
            .select("id, plan_id, status")
            .in("plan_id", planIds)
        : Promise.resolve({ data: [] }),
      planIds.length > 0
        ? supabase
            .from("improvement_plan_checkins")
            .select("id, plan_id, checkin_date")
            .in("plan_id", planIds)
        : Promise.resolve({ data: [] }),
      employeeIds.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in("id", employeeIds)
        : Promise.resolve({ data: [] }),
    ]);

  // Employees and reviews for the create dialog, read only when the caller can
  // actually start a plan.
  const [{ data: companyEmployees }, { data: companyReviews }] = await Promise.all([
    canManage
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .eq("company_id", activeCompany.id)
          .eq("record_status", "active")
          .order("surname")
          .limit(500)
      : Promise.resolve({ data: [] }),
    canManage
      ? supabase
          .from("performance_reviews")
          .select("id, employee_id, cycle_id, status, final_score")
          .eq("company_id", activeCompany.id)
          .order("created_at", { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const cycleIds = [
    ...new Set((companyReviews ?? []).map((review) => review.cycle_id)),
  ];
  const { data: cycles } =
    cycleIds.length > 0
      ? await supabase
          .from("performance_cycles")
          .select("id, code, name")
          .in("id", cycleIds)
      : { data: [] };
  const cycleById = new Map((cycles ?? []).map((cycle) => [cycle.id, cycle]));

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const numberById = new Map(
    (employees ?? []).map((employee) => [employee.id, employee.employee_number]),
  );

  const objectiveCounts = new Map<string, { total: number; open: number }>();
  for (const objective of objectives ?? []) {
    const current = objectiveCounts.get(objective.plan_id) ?? { total: 0, open: 0 };
    current.total += 1;
    if (objective.status === "open") current.open += 1;
    objectiveCounts.set(objective.plan_id, current);
  }
  const checkinCounts = new Map<string, number>();
  for (const checkin of checkins ?? []) {
    checkinCounts.set(checkin.plan_id, (checkinCounts.get(checkin.plan_id) ?? 0) + 1);
  }

  const employeeOptions: PlanEmployeeOption[] = (companyEmployees ?? []).map(
    (employee) => ({
      id: employee.id,
      name: employeeDisplayName(employee),
      employeeNumber: employee.employee_number,
    }),
  );
  const reviewOptions: PlanReviewOption[] = (companyReviews ?? []).map((review) => {
    const cycle = cycleById.get(review.cycle_id);
    return {
      id: review.id,
      employeeId: review.employee_id,
      label: `${cycle ? `${cycle.code} — ${cycle.name}` : "Review"} (${review.status})`,
    };
  });

  const active = planRows.filter((plan) =>
    ["active", "extended"].includes(plan.status),
  );
  const overdue = active.filter((plan) => plan.end_date < todayIso());

  // Both name lookups, both counts, the badge style and the overdue test
  // resolved once per plan. `todayIso()` in particular was being called inside
  // the row body, so it ran once per plan and could in principle straddle
  // midnight partway down the list.
  const today = todayIso();
  const planTableRows = planRows.map((plan) => ({
    plan,
    status: planStatusStyle(plan.status),
    counts: objectiveCounts.get(plan.id) ?? { total: 0, open: 0 },
    checkins: checkinCounts.get(plan.id) ?? 0,
    employeeName: nameById.get(plan.employee_id) ?? "Not visible to you",
    employeeNumber: numberById.get(plan.employee_id) ?? "—",
    managerName: plan.manager_employee_id
      ? (nameById.get(plan.manager_employee_id) ?? "Not visible to you")
      : "—",
    isOverdue:
      ["active", "extended"].includes(plan.status) && plan.end_date < today,
  }));

  return (
    <div>
      <PageHeader
        title="Improvement plans"
        description={`Formal performance improvement plans for ${activeCompany.name}. Only the employee, their manager and HR can see a plan.`}
      >
        <Button asChild variant="ghost">
          <Link href="/performance">← Performance</Link>
        </Button>
        {canManage ? (
          <NewImprovementPlanDialog
            employees={employeeOptions}
            reviews={reviewOptions}
            managers={employeeOptions}
          />
        ) : null}
      </PageHeader>

      {overdue.length > 0 ? (
        <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {plural(overdue.length, "plan")} have passed their end date without
          being closed. Closing a plan requires every objective assessed, at
          least one recorded check-in, and a written outcome.
        </p>
      ) : null}

      <DataTable
        columns={[
          {
            key: "employee",
            header: "Employee",
            hideLabelInCard: true,
            cell: (r) => (
              <>
                <Link
                  href={`/performance/improvement-plans/${r.plan.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {r.employeeName}
                </Link>
                <span className="block font-mono text-xs text-muted-foreground">
                  {r.employeeNumber}
                </span>
              </>
            ),
          },
          {
            key: "reference",
            header: "Reference",
            cell: (r) => (
              <span className="font-mono text-xs">{r.plan.reference ?? "—"}</span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "period",
            header: "Period",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.plan.start_date)} – {formatDate(r.plan.end_date)}
                {r.isOverdue ? (
                  <span className="block text-xs font-medium text-destructive">
                    End date passed
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            key: "objectives",
            header: "Objectives",
            align: "right",
            cell: (r) => (
              <span className="tabular-nums">
                {r.counts.total - r.counts.open}/{r.counts.total}
                {r.counts.open > 0 ? (
                  <span className="block text-xs text-muted-foreground">
                    {r.counts.open} unassessed
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            key: "checkins",
            header: "Check-ins",
            align: "right",
            hideOnMobile: true,
            cell: (r) => <span className="tabular-nums">{r.checkins}</span>,
          },
          {
            key: "manager",
            header: "Manager",
            hideOnMobile: true,
            cell: (r) => (
              <span className="text-muted-foreground">{r.managerName}</span>
            ),
          },
          {
            key: "open",
            header: "Open",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <Button asChild variant="outline" size="xs">
                <Link href={`/performance/improvement-plans/${r.plan.id}`}>
                  Open
                </Link>
              </Button>
            ),
          },
        ]}
        rows={planTableRows}
        rowKey={(r) => r.plan.id}
        // A plan past its end date is tinted, and the Period column says "End
        // date passed" in words beside it.
        rowClassName={(r) =>
          r.isOverdue ? "bg-[var(--status-warn-surface)]" : undefined
        }
        params={{
          page: 1,
          pageSize: Math.max(planTableRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/performance/improvement-plans"
        total={planTableRows.length}
        caption="Performance improvement plans"
        emptyTitle="No improvement plans"
        emptyDescription={
          canManage
            ? "Start a plan when a performance concern needs a formal, supported response with objectives and check-ins."
            : "No improvement plan is visible to you."
        }
      />
    </div>
  );
}
