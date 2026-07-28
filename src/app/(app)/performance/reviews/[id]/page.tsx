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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import {
  cycleStatusStyle,
  formatDate,
  formatDateTime,
  formatPercent,
  goalStatusStyle,
  plural,
  reviewStatusStyle,
} from "@/domains/performance/format";
import { ScoreComparison, ScoreExplanation } from "../../score-explanation";
import {
  AddEvidenceDialog,
  AgreeGoalButton,
  EditGoalDialog,
  NewGoalDialog,
  RecordProgressDialog,
  type ComponentOption,
} from "../../goal-forms";
import {
  RatingsEditor,
  ReviewStageActions,
  type RatingRow,
  type ScalePoint,
} from "./review-actions";

export const metadata: Metadata = { title: "Performance review" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function PerformanceReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // No permission gate here beyond an active session: the review row itself is
  // the boundary. A manager, a performance holder, and the employee once the
  // review has been shared all reach it through RLS; anyone else sees nothing.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: review } = await supabase
    .from("performance_reviews")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!review) notFound();

  const { data: cycle } = await supabase
    .from("performance_cycles")
    .select("*")
    .eq("id", review.cycle_id)
    .maybeSingle();
  if (!cycle) notFound();

  const [
    { data: myEmployeeId },
    { data: employee },
    { data: reviewer },
    { data: scale },
    { data: scalePoints },
    { data: goals },
    { data: goalRatings },
    { data: competencyRatings },
    { data: evidence },
    { data: adjustments },
    { data: assignments },
  ] = await Promise.all([
    supabase.rpc("current_employee_id"),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("id", review.employee_id)
      .maybeSingle(),
    review.reviewer_employee_id
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .eq("id", review.reviewer_employee_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    cycle.rating_scale_id
      ? supabase
          .from("rating_scales")
          .select("id, code, name, description")
          .eq("id", cycle.rating_scale_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    cycle.rating_scale_id
      ? supabase
          .from("rating_scale_points")
          .select("*")
          .eq("scale_id", cycle.rating_scale_id)
          .order("sort_order")
      : Promise.resolve({ data: [] }),
    supabase
      .from("employee_goals")
      .select("*")
      .eq("cycle_id", review.cycle_id)
      .eq("employee_id", review.employee_id)
      .order("sort_order"),
    supabase.from("review_goal_ratings").select("*").eq("review_id", review.id),
    supabase
      .from("review_competency_ratings")
      .select("*")
      .eq("review_id", review.id),
    supabase
      .from("performance_evidence")
      .select("*")
      .eq("cycle_id", review.cycle_id)
      .eq("employee_id", review.employee_id)
      .order("evidence_date", { ascending: false }),
    supabase
      .from("calibration_adjustments")
      .select("*")
      .eq("review_id", review.id)
      .order("adjusted_at", { ascending: false }),
    supabase
      .from("competency_assignments")
      .select("framework_id, company_id, priority")
      .order("priority"),
  ]);

  const goalRows = goals ?? [];
  const goalRatingRows = goalRatings ?? [];
  const competencyRatingRows = competencyRatings ?? [];
  const evidenceRows = evidence ?? [];
  const adjustmentRows = adjustments ?? [];
  const pointRows = scalePoints ?? [];

  // Competencies come from the frameworks assigned to this company, plus any
  // competency already rated on this review so nothing rated disappears if the
  // assignment changes mid-cycle.
  const frameworkIds = [
    ...new Set(
      (assignments ?? [])
        .filter(
          (assignment) =>
            assignment.company_id === null ||
            assignment.company_id === cycle.company_id,
        )
        .map((assignment) => assignment.framework_id),
    ),
  ];
  const ratedCompetencyIds = competencyRatingRows.map((row) => row.competency_id);

  const [{ data: frameworkCompetencies }, { data: ratedCompetencies }, { data: progress }] =
    await Promise.all([
      frameworkIds.length > 0
        ? supabase
            .from("competencies")
            .select("*")
            .in("framework_id", frameworkIds)
            .eq("is_archived", false)
            .order("sort_order")
        : Promise.resolve({ data: [] }),
      ratedCompetencyIds.length > 0
        ? supabase.from("competencies").select("*").in("id", ratedCompetencyIds)
        : Promise.resolve({ data: [] }),
      goalRows.length > 0
        ? supabase
            .from("goal_progress_updates")
            .select("*")
            .in(
              "goal_id",
              goalRows.map((goal) => goal.id),
            )
            .order("update_date", { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

  const competencyById = new Map(
    [...(frameworkCompetencies ?? []), ...(ratedCompetencies ?? [])].map(
      (competency) => [competency.id, competency],
    ),
  );
  const competencyRows = [...competencyById.values()].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  );

  // Session and actor names for the calibration history, read separately
  // because both are restricted tables in their own right.
  const sessionIds = [...new Set(adjustmentRows.map((row) => row.session_id))];
  const actorIds = [
    ...new Set(
      adjustmentRows
        .map((row) => row.adjusted_by)
        .filter((value): value is string => value !== null),
    ),
  ];
  const [{ data: sessions }, { data: actors }] = await Promise.all([
    sessionIds.length > 0
      ? supabase.from("calibration_sessions").select("id, name").in("id", sessionIds)
      : Promise.resolve({ data: [] }),
    actorIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", actorIds)
      : Promise.resolve({ data: [] }),
  ]);
  const sessionNameById = new Map(
    (sessions ?? []).map((session) => [session.id, session.name]),
  );
  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );

  const goalRatingByGoal = new Map(
    goalRatingRows.map((rating) => [rating.goal_id, rating]),
  );
  const competencyRatingByCompetency = new Map(
    competencyRatingRows.map((rating) => [rating.competency_id, rating]),
  );

  const canManage = ctx.permissions.has(PERMISSIONS.PERFORMANCE_MANAGE);
  const isSubject = myEmployeeId === review.employee_id;
  const isReviewer =
    review.reviewer_employee_id !== null && myEmployeeId === review.reviewer_employee_id;
  const canRate = canManage || isReviewer;
  const finalised = review.status === "finalised";

  const points: ScalePoint[] = pointRows.map((point) => ({
    value: Number(point.value),
    label: point.label,
    description: point.description,
    evidenceExpectation: point.evidence_expectation,
  }));

  const goalRatingRowsForEditor: RatingRow[] = goalRows.map((goal) => {
    const rating = goalRatingByGoal.get(goal.id);
    return {
      id: goal.id,
      name: goal.title,
      weight: Number(goal.weight),
      detail: goal.measure,
      selfScore: rating?.self_score ?? null,
      selfComment: rating?.self_comment ?? null,
      managerScore: rating?.manager_score ?? null,
      managerComment: rating?.manager_comment ?? null,
      evidenceCount: rating?.evidence_count ?? 0,
    };
  });

  const competencyRatingRowsForEditor: RatingRow[] = competencyRows.map((competency) => {
    const rating = competencyRatingByCompetency.get(competency.id);
    return {
      id: competency.id,
      name: competency.name,
      weight: Number(competency.weight),
      detail: competency.description,
      selfScore: rating?.self_score ?? null,
      selfComment: rating?.self_comment ?? null,
      managerScore: rating?.manager_score ?? null,
      managerComment: rating?.manager_comment ?? null,
      evidenceCount: rating?.evidence_count ?? 0,
    };
  });

  const goalOptions: ComponentOption[] = goalRows.map((goal) => ({
    id: goal.id,
    label: goal.title,
  }));
  const competencyOptions: ComponentOption[] = competencyRows.map((competency) => ({
    id: competency.id,
    label: competency.name,
  }));

  const employeeName = employee ? employeeDisplayName(employee) : "This employee";
  const reviewerName = reviewer ? employeeDisplayName(reviewer) : null;
  const status = reviewStatusStyle(review.status);
  const cycleStatus = cycleStatusStyle(cycle.status);
  const unratedGoals = goalRows.filter(
    (goal) =>
      goal.status !== "draft" &&
      goal.status !== "withdrawn" &&
      (goalRatingByGoal.get(goal.id)?.manager_score ?? null) === null,
  );

  return (
    <div>
      <PageHeader
        title={employeeName}
        description={`${cycle.name} (${cycle.code}) · ${formatDate(
          cycle.period_start,
        )} – ${formatDate(cycle.period_end)}${
          reviewerName ? ` · reviewer ${reviewerName}` : ""
        }`}
      >
        <Button asChild variant="ghost">
          <Link href={`/performance/cycles/${cycle.id}`}>← Cycle</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant={cycleStatus.variant} className={cycleStatus.className}>
          Cycle: {cycleStatus.label}
        </Badge>
        {employee?.employee_number ? (
          <Badge variant="outline">{employee.employee_number}</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {formatPercent(cycle.goal_weight_percent, 0)} goals ·{" "}
          {formatPercent(cycle.competency_weight_percent, 0)} competencies ·{" "}
          {scale ? `${scale.code} scale` : "no rating scale"}
        </span>
      </div>

      <div className="mb-6">
        <ReviewStageActions
          reviewId={review.id}
          status={review.status}
          hasCalculatedScore={review.calculated_score !== null}
          canRate={canRate}
          canManage={canManage}
          isSubject={isSubject}
        />
      </div>

      <div className="grid gap-6">
        {/* Scores */}
        <Card>
          <CardHeader>
            <CardTitle>Score</CardTitle>
            <CardDescription>
              The score the ratings produced, any adjustment a calibration panel
              made, and the figure that was finalised. A calibrated score never
              replaces the calculated one — both are kept.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ScoreComparison
              calculatedScore={review.calculated_score}
              calibratedScore={review.calibrated_score}
              finalScore={review.final_score}
              finalRatingLabel={review.final_rating_label}
              adjustments={adjustmentRows.map((adjustment) => ({
                id: adjustment.id,
                previous_score: adjustment.previous_score,
                adjusted_score: adjustment.adjusted_score,
                delta: adjustment.delta,
                reason: adjustment.reason,
                adjusted_at: adjustment.adjusted_at,
                session_name: sessionNameById.get(adjustment.session_id) ?? null,
                adjusted_by_name: adjustment.adjusted_by
                  ? (actorNameById.get(adjustment.adjusted_by) ?? null)
                  : null,
              }))}
            />
          </CardContent>
        </Card>

        {/* PRF-002 */}
        <Card>
          <CardHeader>
            <CardTitle>How this score was calculated</CardTitle>
            <CardDescription>
              Produced by the database from the same rating lines that produced
              the score, so the explanation cannot drift from the figure it
              explains.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ScoreExplanation
              reviewId={review.id}
              calculatedScore={review.calculated_score}
              goalScore={review.goal_score}
              competencyScore={review.competency_score}
              goalWeightPercent={cycle.goal_weight_percent}
              competencyWeightPercent={cycle.competency_weight_percent}
              minEvidenceItems={cycle.min_evidence_items}
            />
          </CardContent>
        </Card>

        {/* Ratings */}
        <Card>
          <CardHeader>
            <CardTitle>Ratings</CardTitle>
            <CardDescription>
              Self and manager scores side by side. Only the manager score feeds
              the calculation; the self score is kept so the difference between
              the two is visible.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              {unratedGoals.length > 0 && !finalised ? (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  {plural(unratedGoals.length, "goal")} still have no manager
                  rating. The database refuses to finalise a review while any
                  agreed goal is unrated.
                </p>
              ) : null}
              <RatingsEditor
                reviewId={review.id}
                points={points}
                goals={goalRatingRowsForEditor}
                competencies={competencyRatingRowsForEditor}
                selfComment={review.self_comment}
                managerComment={review.manager_comment}
                allowSelfAssessment={cycle.allow_self_assessment}
                canRate={canRate}
                locked={finalised}
              />
            </div>
          </CardContent>
        </Card>

        {/* Goals */}
        <Card>
          <CardHeader>
            <CardTitle>Goals</CardTitle>
            <CardDescription>
              What was agreed for this cycle, and how each goal has moved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canRate ? (
                <div className="flex flex-wrap gap-2">
                  <NewGoalDialog
                    cycleId={cycle.id}
                    employeeId={review.employee_id}
                  />
                </div>
              ) : null}

              {goalRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No goals have been set for this employee in this cycle.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {goalRows.map((goal) => {
                    const goalStatus = goalStatusStyle(goal.status);
                    const updates = (progress ?? []).filter(
                      (update) => update.goal_id === goal.id,
                    );
                    return (
                      <li key={goal.id} className="px-3 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{goal.title}</p>
                            <p className="text-sm text-muted-foreground">
                              {goal.description ?? goal.measure ?? "No description"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Weight {goal.weight}
                              {goal.target_value !== null
                                ? ` · target ${goal.target_value}${goal.unit ? ` ${goal.unit}` : ""}`
                                : ""}
                              {goal.actual_value !== null
                                ? ` · actual ${goal.actual_value}`
                                : ""}
                              {goal.progress_percent !== null
                                ? ` · ${formatPercent(goal.progress_percent, 0)} complete`
                                : ""}
                              {goal.due_date ? ` · due ${formatDate(goal.due_date)}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <Badge
                              variant={goalStatus.variant}
                              className={goalStatus.className}
                            >
                              {goalStatus.label}
                            </Badge>
                            {canRate && !finalised ? (
                              <>
                                {goal.status === "draft" ? (
                                  <AgreeGoalButton goalId={goal.id} />
                                ) : null}
                                <RecordProgressDialog
                                  goalId={goal.id}
                                  goalTitle={goal.title}
                                  currentProgress={goal.progress_percent}
                                />
                                <EditGoalDialog
                                  goal={{
                                    id: goal.id,
                                    title: goal.title,
                                    description: goal.description,
                                    measure: goal.measure,
                                    targetValue: goal.target_value,
                                    actualValue: goal.actual_value,
                                    unit: goal.unit,
                                    weight: goal.weight,
                                    dueDate: goal.due_date,
                                    status: goal.status,
                                  }}
                                />
                              </>
                            ) : null}
                          </div>
                        </div>
                        {updates.length > 0 ? (
                          <ul className="mt-2 grid gap-1 border-t pt-2">
                            {updates.map((update) => (
                              <li
                                key={update.id}
                                className="text-xs text-muted-foreground"
                              >
                                {formatDate(update.update_date)} ·{" "}
                                {update.progress_percent !== null
                                  ? `${formatPercent(update.progress_percent, 0)} · `
                                  : ""}
                                {update.note ?? "No note"}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Evidence */}
        <Card>
          <CardHeader>
            <CardTitle>Evidence</CardTitle>
            <CardDescription>
              What each rating rests on. The count against a goal or competency
              is what the database checks before a top rating can be finalised.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canRate ? (
                <div className="flex flex-wrap gap-2">
                  <AddEvidenceDialog
                    cycleId={cycle.id}
                    employeeId={review.employee_id}
                    goals={goalOptions}
                    competencies={competencyOptions}
                  />
                </div>
              ) : null}

              {evidenceRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No evidence has been recorded for this employee in this cycle.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Title</TableHead>
                        <TableHead>Kind</TableHead>
                        <TableHead>Supports</TableHead>
                        <TableHead>Detail</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {evidenceRows.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="whitespace-nowrap">
                            {formatDate(item.evidence_date)}
                          </TableCell>
                          <TableCell className="font-medium">{item.title}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{item.evidence_type}</Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {item.goal_id
                              ? (goalRows.find((goal) => goal.id === item.goal_id)
                                  ?.title ?? "A goal")
                              : item.competency_id
                                ? (competencyById.get(item.competency_id)?.name ??
                                  "A competency")
                                : "Not attached"}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {item.detail ?? "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Record of the conversation */}
        <Card>
          <CardHeader>
            <CardTitle>Record</CardTitle>
            <CardDescription>
              When each step happened, and what the employee said when they
              acknowledged the review.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Self-assessment</dt>
                <dd className="mt-0.5 text-sm">
                  {formatDateTime(review.self_submitted_at)}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Manager review</dt>
                <dd className="mt-0.5 text-sm">
                  {formatDateTime(review.manager_submitted_at)}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Shared</dt>
                <dd className="mt-0.5 text-sm">{formatDateTime(review.shared_at)}</dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Acknowledged</dt>
                <dd className="mt-0.5 text-sm">
                  {formatDateTime(review.acknowledged_at)}
                </dd>
              </div>
            </dl>
            {review.employee_acknowledgement ? (
              <div className="mt-3 rounded-md border p-3">
                <p className="text-xs text-muted-foreground">
                  The employee&rsquo;s own words
                </p>
                <p className="mt-1 text-sm">{review.employee_acknowledgement}</p>
              </div>
            ) : null}
            {review.finalised_at ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Finalised {formatDateTime(review.finalised_at)}. Scores and
                ratings are frozen from that point.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
