import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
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
import {
  daysUntil,
  formatDate,
  isTaskOverdue,
  planStatusStyle,
  plural,
  probationStatusStyle,
  PROBATION_SOON_DAYS,
  relativeDays,
  SETTLED_TASK_STATUSES,
} from "./format";
import {
  NewOnboardingPlanDialog,
  StartProbationDialog,
  type EmployeeOption,
  type TemplateOption,
} from "./onboarding-forms";

export const metadata: Metadata = { title: "Onboarding" };

/** Plans still being worked, as opposed to completed or cancelled ones. */
const ACTIVE_PLAN_STATUSES = ["not_started", "in_progress"];
/** Probation periods that have not been decided yet. */
const OPEN_PROBATION_STATUSES = ["active", "extended"];

interface PlanProgress {
  total: number;
  settled: number;
  overdue: number;
}

function ProgressBar({ progress }: { progress: PlanProgress }) {
  const percent =
    progress.total === 0
      ? 0
      : Math.round((progress.settled / progress.total) * 100);
  return (
    <div className="flex items-center gap-2">
      <div
        className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Tasks completed"
      >
        <div
          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
        {progress.settled}/{progress.total}
      </span>
    </div>
  );
}

export default async function OnboardingPage() {
  const ctx = await requirePermission(PERMISSIONS.ONBOARDING_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.ONBOARDING_MANAGE);
  const supabase = await getServerSupabase();

  const [{ data: plans }, { data: probations }, { data: templates }, { data: employees }] =
    await Promise.all([
      supabase
        .from("onboarding_plans")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("start_date", { ascending: false })
        .limit(200),
      supabase
        .from("probation_periods")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("end_date")
        .limit(200),
      supabase
        .from("onboarding_templates")
        .select("id, code, name, company_id, is_archived")
        .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
        .eq("is_archived", false)
        .order("code"),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number, current_start_date")
        .eq("company_id", activeCompany.id)
        .eq("record_status", "active")
        .order("surname")
        .limit(1000),
    ]);

  const planRows = plans ?? [];
  const probationRows = probations ?? [];
  const templateRows = templates ?? [];
  const employeeRows = employees ?? [];

  // One query for the tasks of every plan on screen; progress and overdue
  // counts are worked out here rather than with a round trip per plan.
  const planIds = planRows.map((plan) => plan.id);
  const { data: tasks } = planIds.length
    ? await supabase
        .from("onboarding_tasks")
        .select("id, plan_id, title, status, due_date")
        .in("plan_id", planIds)
    : { data: [] };
  const taskRows = tasks ?? [];

  const progressByPlan = new Map<string, PlanProgress>();
  for (const task of taskRows) {
    const progress = progressByPlan.get(task.plan_id) ?? {
      total: 0,
      settled: 0,
      overdue: 0,
    };
    progress.total += 1;
    if (SETTLED_TASK_STATUSES.has(task.status)) progress.settled += 1;
    if (isTaskOverdue(task)) progress.overdue += 1;
    progressByPlan.set(task.plan_id, progress);
  }
  const emptyProgress: PlanProgress = { total: 0, settled: 0, overdue: 0 };

  const employeeById = new Map(employeeRows.map((employee) => [employee.id, employee]));
  const nameFor = (employeeId: string): string => {
    const employee = employeeById.get(employeeId);
    return employee ? employeeDisplayName(employee) : "Unknown employee";
  };

  const activePlans = planRows.filter((plan) =>
    ACTIVE_PLAN_STATUSES.includes(plan.status),
  );
  const finishedPlans = planRows.filter((plan) => plan.status === "completed");
  const openProbations = probationRows.filter((probation) =>
    OPEN_PROBATION_STATUSES.includes(probation.status),
  );
  const decidedProbations = probationRows.filter(
    (probation) => !OPEN_PROBATION_STATUSES.includes(probation.status),
  );

  const totalOverdue = activePlans.reduce(
    (sum, plan) => sum + (progressByPlan.get(plan.id)?.overdue ?? 0),
    0,
  );
  const endingSoon = openProbations.filter((probation) => {
    const days = daysUntil(probation.end_date);
    return days !== null && days <= PROBATION_SOON_DAYS;
  });

  // A plan and an open probation are both one-per-employee, so anyone who
  // already has one is not offered in the dialogs.
  const employeesWithPlan = new Set(
    planRows
      .filter((plan) => plan.status !== "cancelled")
      .map((plan) => plan.employee_id),
  );
  const employeesOnProbation = new Set(
    openProbations.map((probation) => probation.employee_id),
  );
  const toOption = (employee: (typeof employeeRows)[number]): EmployeeOption => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
    startDate: employee.current_start_date,
  });
  const planCandidates: EmployeeOption[] = employeeRows
    .filter((employee) => !employeesWithPlan.has(employee.id))
    .map(toOption);
  const probationCandidates: EmployeeOption[] = employeeRows
    .filter((employee) => !employeesOnProbation.has(employee.id))
    .map(toOption);
  const templateOptions: TemplateOption[] = templateRows.map((template) => ({
    id: template.id,
    label: `${template.code} — ${template.name}${
      template.company_id === null ? " (group default)" : ""
    }`,
  }));

  return (
    <div>
      <PageHeader
        title="Onboarding & probation"
        description={`New starter plans and probation periods for ${activeCompany.name}.`}
      >
        <Button asChild variant="ghost">
          <Link href="/onboarding/templates">Templates</Link>
        </Button>
        {canManage ? (
          <>
            <StartProbationDialog employees={probationCandidates} />
            <NewOnboardingPlanDialog
              employees={planCandidates}
              templates={templateOptions}
            />
          </>
        ) : null}
      </PageHeader>

      {totalOverdue > 0 ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(totalOverdue, "onboarding task")} across{" "}
            {plural(
              activePlans.filter(
                (plan) => (progressByPlan.get(plan.id)?.overdue ?? 0) > 0,
              ).length,
              "plan",
            )}{" "}
            passed their due date and are still outstanding.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Active plans */}
        <Card>
          <CardHeader>
            <CardTitle>Active onboarding plans</CardTitle>
            <CardDescription>
              Progress counts a task as done once it is completed or waived. A
              plan closes itself when nothing is left outstanding.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {activePlans.length === 0 ? (
              <EmptyState
                title="No onboarding in progress"
                description={
                  canManage
                    ? "Create a plan for a new starter from a template. Task due dates are worked out from their start date."
                    : "No new starter currently has an open onboarding plan in this company."
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>New starter</TableHead>
                        <TableHead>Started</TableHead>
                        <TableHead>Target</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Progress</TableHead>
                        <TableHead>Overdue</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activePlans.map((plan) => {
                        const progress = progressByPlan.get(plan.id) ?? emptyProgress;
                        const status = planStatusStyle(plan.status);
                        return (
                          <TableRow key={plan.id}>
                            <TableCell className="font-medium">
                              <Link
                                href={`/onboarding/${plan.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {nameFor(plan.employee_id)}
                              </Link>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(plan.start_date)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(plan.target_completion_date)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={status.variant}
                                className={status.className}
                              >
                                {status.label}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <ProgressBar progress={progress} />
                            </TableCell>
                            <TableCell>
                              {progress.overdue > 0 ? (
                                <Badge variant="destructive">
                                  {progress.overdue}
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/onboarding/${plan.id}`}>Open</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {activePlans.map((plan) => {
                    const progress = progressByPlan.get(plan.id) ?? emptyProgress;
                    const status = planStatusStyle(plan.status);
                    return (
                      <Link
                        key={plan.id}
                        href={`/onboarding/${plan.id}`}
                        className="rounded-lg border p-3 transition-colors hover:bg-muted/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">
                            {nameFor(plan.employee_id)}
                          </span>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Started {formatDate(plan.start_date)} · target{" "}
                          {formatDate(plan.target_completion_date)}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <ProgressBar progress={progress} />
                          {progress.overdue > 0 ? (
                            <Badge variant="destructive">
                              {plural(progress.overdue, "overdue task")}
                            </Badge>
                          ) : null}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Probation */}
        <Card>
          <CardHeader>
            <CardTitle>Probation periods</CardTitle>
            <CardDescription>
              Periods still open, soonest to end first. A decision needs every
              objective assessed and recorded reasoning.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {openProbations.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No probation period is currently open in this company.
              </p>
            ) : (
              <div className="grid gap-3">
                {endingSoon.length > 0 ? (
                  <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    {plural(endingSoon.length, "probation period")} end within{" "}
                    {PROBATION_SOON_DAYS} days and need a decision.
                  </p>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Started</TableHead>
                        <TableHead>Ends</TableHead>
                        <TableHead>Remaining</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {openProbations.map((probation) => {
                        const status = probationStatusStyle(probation.status);
                        const days = daysUntil(probation.end_date);
                        const urgent = days !== null && days <= PROBATION_SOON_DAYS;
                        return (
                          <TableRow key={probation.id}>
                            <TableCell className="font-medium">
                              <Link
                                href={`/onboarding/probation/${probation.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {nameFor(probation.employee_id)}
                              </Link>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(probation.start_date)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(probation.end_date)}
                            </TableCell>
                            <TableCell
                              className={`whitespace-nowrap ${
                                urgent
                                  ? "font-medium text-destructive"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {relativeDays(probation.end_date)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={status.variant}
                                className={status.className}
                              >
                                {status.label}
                              </Badge>
                              {probation.extension_count > 0 ? (
                                <span className="ml-2 text-xs text-muted-foreground">
                                  ×{probation.extension_count}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/onboarding/probation/${probation.id}`}>
                                  Open
                                </Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Settled records stay reachable */}
        {finishedPlans.length > 0 || decidedProbations.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Closed records</CardTitle>
              <CardDescription>
                Completed plans and decided probations, kept for reference.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="grid gap-2">
                  <h3 className="text-sm font-medium">
                    Completed plans ({finishedPlans.length})
                  </h3>
                  {finishedPlans.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None yet.</p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {finishedPlans.map((plan) => (
                        <li key={plan.id} className="px-3 py-2 text-sm">
                          <Link
                            href={`/onboarding/${plan.id}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {nameFor(plan.employee_id)}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            Started {formatDate(plan.start_date)} · completed{" "}
                            {formatDate(plan.completed_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="grid gap-2">
                  <h3 className="text-sm font-medium">
                    Decided probations ({decidedProbations.length})
                  </h3>
                  {decidedProbations.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None yet.</p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {decidedProbations.map((probation) => {
                        const status = probationStatusStyle(probation.status);
                        return (
                          <li
                            key={probation.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                          >
                            <span>
                              <Link
                                href={`/onboarding/probation/${probation.id}`}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {nameFor(probation.employee_id)}
                              </Link>
                              <span className="block text-xs text-muted-foreground">
                                Decided {formatDate(probation.decided_at)}
                              </span>
                            </span>
                            <Badge variant={status.variant} className={status.className}>
                              {status.label}
                            </Badge>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
