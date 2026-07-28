import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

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
import { PageHeader } from "@/components/shell/page-header";
import {
  formatDate,
  formatDateTime,
  objectiveStatusStyle,
  planStatusStyle,
  plural,
  todayIso,
} from "@/domains/performance/format";
import {
  ActivatePlanButton,
  AddCheckinDialog,
  AddObjectiveDialog,
  AssessObjectiveDialog,
  ClosePlanDialog,
} from "./plan-actions";

export const metadata: Metadata = { title: "Improvement plan" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function ImprovementPlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The plan row is the boundary: RLS shows it to the employee, their manager
  // and performance managers only.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: plan } = await supabase
    .from("improvement_plans")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!plan) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.PERFORMANCE_MANAGE);

  const [{ data: objectives }, { data: checkins }, { data: employees }, { data: review }] =
    await Promise.all([
      supabase
        .from("improvement_plan_objectives")
        .select("*")
        .eq("plan_id", plan.id)
        .order("sort_order"),
      supabase
        .from("improvement_plan_checkins")
        .select("*")
        .eq("plan_id", plan.id)
        .order("checkin_date", { ascending: false }),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .in(
          "id",
          [plan.employee_id, plan.manager_employee_id, plan.hr_employee_id].filter(
            (value): value is string => value !== null,
          ),
        ),
      plan.review_id
        ? supabase
            .from("performance_reviews")
            .select("id, cycle_id, final_score, final_rating_label, status")
            .eq("id", plan.review_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const objectiveRows = objectives ?? [];
  const checkinRows = checkins ?? [];
  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  const conductorIds = [
    ...new Set(
      checkinRows
        .map((checkin) => checkin.conducted_by)
        .filter((value): value is string => value !== null),
    ),
  ];
  const { data: conductors } =
    conductorIds.length > 0
      ? await supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", conductorIds)
      : { data: [] };
  for (const conductor of conductors ?? []) {
    nameById.set(conductor.id, employeeDisplayName(conductor));
  }

  const status = planStatusStyle(plan.status);
  const openObjectives = objectiveRows.filter(
    (objective) => objective.status === "open",
  ).length;
  const isOpen = ["active", "extended"].includes(plan.status);
  const isDraft = plan.status === "draft";
  const overdue = isOpen && plan.end_date < todayIso();
  const employeeName = nameById.get(plan.employee_id) ?? "This employee";

  return (
    <div>
      <PageHeader
        title={employeeName}
        description={`Improvement plan${plan.reference ? ` ${plan.reference}` : ""} · ${formatDate(
          plan.start_date,
        )} – ${formatDate(plan.end_date)}`}
      >
        <Button asChild variant="ghost">
          <Link href="/performance/improvement-plans">← All plans</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <span className="text-sm text-muted-foreground">
          {plural(objectiveRows.length, "objective")} ·{" "}
          {plural(checkinRows.length, "check-in")} · check in every{" "}
          {plan.review_frequency_days} days
        </span>
        {overdue ? (
          <Badge variant="destructive">End date passed</Badge>
        ) : null}
      </div>

      {canManage ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {isDraft ? <ActivatePlanButton planId={plan.id} /> : null}
          {isOpen ? (
            <ClosePlanDialog
              planId={plan.id}
              currentEnd={plan.end_date}
              openObjectives={openObjectives}
              checkinCount={checkinRows.length}
            />
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* The case */}
        <Card>
          <CardHeader>
            <CardTitle>The plan</CardTitle>
            <CardDescription>
              Why the plan exists, what the concerns are, and what support is
              being offered.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div>
                <p className="text-xs text-muted-foreground uppercase">Reason</p>
                <p className="mt-0.5 text-sm">{plan.reason}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">Concerns</p>
                <p className="mt-0.5 text-sm whitespace-pre-line">{plan.concerns}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">
                  Support offered
                </p>
                <p className="mt-0.5 text-sm whitespace-pre-line">
                  {plan.support_offered ?? "Nothing recorded."}
                </p>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Manager</dt>
                  <dd className="mt-0.5 text-sm">
                    {plan.manager_employee_id
                      ? (nameById.get(plan.manager_employee_id) ?? "Not visible to you")
                      : "Not recorded"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">HR contact</dt>
                  <dd className="mt-0.5 text-sm">
                    {plan.hr_employee_id
                      ? (nameById.get(plan.hr_employee_id) ?? "Not visible to you")
                      : "Not recorded"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Linked review</dt>
                  <dd className="mt-0.5 text-sm">
                    {review ? (
                      <Link
                        href={`/performance/reviews/${review.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {review.final_rating_label ?? review.status}
                      </Link>
                    ) : (
                      "Not linked"
                    )}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Acknowledged</dt>
                  <dd className="mt-0.5 text-sm">
                    {formatDateTime(plan.employee_acknowledged_at)}
                  </dd>
                </div>
              </dl>
              {plan.outcome_note ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground uppercase">
                    Recorded outcome
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {plan.outcome_note}
                  </p>
                  {plan.decided_at ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Decided {formatDateTime(plan.decided_at)}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Objectives */}
        <Card>
          <CardHeader>
            <CardTitle>Objectives</CardTitle>
            <CardDescription>
              What has to change, how it will be measured, and how it turned
              out. Every objective must be assessed before the plan can be
              closed as successful or unsuccessful.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canManage && (isDraft || isOpen) ? (
                <div className="flex flex-wrap gap-2">
                  <AddObjectiveDialog planId={plan.id} />
                </div>
              ) : null}

              {objectiveRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No objectives have been set. A plan with no objectives asks the
                  employee to improve without saying what that means.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {objectiveRows.map((objective) => {
                    const objectiveStatus = objectiveStatusStyle(objective.status);
                    return (
                      <li key={objective.id} className="px-3 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{objective.title}</p>
                            {objective.description ? (
                              <p className="text-sm text-muted-foreground">
                                {objective.description}
                              </p>
                            ) : null}
                            <p className="mt-1 text-xs text-muted-foreground">
                              Measured by: {objective.measure}
                              {objective.target_date
                                ? ` · target ${formatDate(objective.target_date)}`
                                : ""}
                            </p>
                            {objective.assessment_note ? (
                              <p className="mt-1 text-sm">
                                {objective.assessment_note}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge
                              variant={objectiveStatus.variant}
                              className={objectiveStatus.className}
                            >
                              {objectiveStatus.label}
                            </Badge>
                            {canManage && (isDraft || isOpen) ? (
                              <AssessObjectiveDialog
                                objectiveId={objective.id}
                                title={objective.title}
                                currentStatus={objective.status}
                                currentNote={objective.assessment_note}
                              />
                            ) : null}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Check-ins */}
        <Card>
          <CardHeader>
            <CardTitle>Check-ins</CardTitle>
            <CardDescription>
              The record that support was actually given. At least one is
              required before the plan can be closed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canManage && isOpen ? (
                <div className="flex flex-wrap gap-2">
                  <AddCheckinDialog planId={plan.id} />
                </div>
              ) : null}

              {checkinRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No check-in has been recorded yet.
                </p>
              ) : (
                <ol className="grid gap-3">
                  {checkinRows.map((checkin) => (
                    <li key={checkin.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          {formatDate(checkin.checkin_date)}
                          {checkin.conducted_by
                            ? ` · ${nameById.get(checkin.conducted_by) ?? "Conducted by a manager"}`
                            : ""}
                        </p>
                        {checkin.is_on_track === null ? (
                          <Badge variant="outline">Too early to say</Badge>
                        ) : checkin.is_on_track ? (
                          <Badge
                            variant="default"
                            className="bg-emerald-600 text-white dark:bg-emerald-700"
                          >
                            On track
                          </Badge>
                        ) : (
                          <Badge variant="destructive">Not on track</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-sm whitespace-pre-line">
                        {checkin.progress_summary}
                      </p>
                      {checkin.support_provided ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          Support: {checkin.support_provided}
                        </p>
                      ) : null}
                      {checkin.employee_comment ? (
                        <p className="mt-1 text-sm">
                          <span className="text-muted-foreground">
                            The employee said:{" "}
                          </span>
                          {checkin.employee_comment}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
