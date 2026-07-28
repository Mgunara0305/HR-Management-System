import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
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
  cycleStatusStyle,
  formatDate,
  formatDateTime,
  formatPercent,
  formatRating,
  goalStatusStyle,
  plural,
  reviewStatusStyle,
} from "@/domains/performance/format";
import {
  ScoreComparison,
  ScoreExplanation,
} from "../../performance/score-explanation";
import {
  AddEvidenceDialog,
  RecordProgressDialog,
  type ComponentOption,
} from "../../performance/goal-forms";
import { AcknowledgeReviewButton } from "./acknowledge-review";

export const metadata: Metadata = { title: "My performance" };

const DESCRIPTION =
  "Your goals, the evidence behind them, and your review once it has been shared with you.";

export default async function MyPerformancePage() {
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My performance" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is nothing to show here."
        />
      </div>
    );
  }

  const [{ data: participants }, { data: goals }, { data: evidence }, { data: reviews }] =
    await Promise.all([
      supabase
        .from("performance_cycle_participants")
        .select("cycle_id, reviewer_employee_id, is_eligible, exclusion_reason")
        .eq("employee_id", employeeId),
      supabase
        .from("employee_goals")
        .select("*")
        .eq("employee_id", employeeId)
        .order("sort_order"),
      supabase
        .from("performance_evidence")
        .select("*")
        .eq("employee_id", employeeId)
        .order("evidence_date", { ascending: false }),
      // RLS returns a review only once it has been shared, acknowledged or
      // finalised. Anything earlier is simply not there for the employee.
      supabase
        .from("performance_reviews")
        .select("*")
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false }),
    ]);

  const participantRows = participants ?? [];
  const goalRows = goals ?? [];
  const evidenceRows = evidence ?? [];
  const reviewRows = reviews ?? [];

  const cycleIds = [
    ...new Set([
      ...participantRows.map((participant) => participant.cycle_id),
      ...goalRows.map((goal) => goal.cycle_id),
      ...reviewRows.map((review) => review.cycle_id),
    ]),
  ];

  const [{ data: cycles }, { data: progress }] = await Promise.all([
    cycleIds.length > 0
      ? supabase
          .from("performance_cycles")
          .select("*")
          .in("id", cycleIds)
          .order("period_start", { ascending: false })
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

  const cycleRows = cycles ?? [];
  const progressRows = progress ?? [];

  // Ratings and competency names for the reviews that are actually visible.
  const visibleReviewIds = reviewRows.map((review) => review.id);
  const [{ data: goalRatings }, { data: competencyRatings }] = await Promise.all([
    visibleReviewIds.length > 0
      ? supabase
          .from("review_goal_ratings")
          .select("*")
          .in("review_id", visibleReviewIds)
      : Promise.resolve({ data: [] }),
    visibleReviewIds.length > 0
      ? supabase
          .from("review_competency_ratings")
          .select("*")
          .in("review_id", visibleReviewIds)
      : Promise.resolve({ data: [] }),
  ]);

  const competencyIds = [
    ...new Set((competencyRatings ?? []).map((rating) => rating.competency_id)),
  ];
  const scaleIds = [
    ...new Set(
      cycleRows
        .map((cycle) => cycle.rating_scale_id)
        .filter((value): value is string => value !== null),
    ),
  ];
  const [{ data: competencies }, { data: scalePoints }] = await Promise.all([
    competencyIds.length > 0
      ? supabase.from("competencies").select("id, name").in("id", competencyIds)
      : Promise.resolve({ data: [] }),
    scaleIds.length > 0
      ? supabase
          .from("rating_scale_points")
          .select("scale_id, value, label")
          .in("scale_id", scaleIds)
      : Promise.resolve({ data: [] }),
  ]);

  const competencyNameById = new Map(
    (competencies ?? []).map((competency) => [competency.id, competency.name]),
  );
  const goalTitleById = new Map(goalRows.map((goal) => [goal.id, goal.title]));
  const scaleMaxByScale = new Map<string, number>();
  for (const point of scalePoints ?? []) {
    const current = scaleMaxByScale.get(point.scale_id) ?? Number.NEGATIVE_INFINITY;
    if (Number(point.value) > current) {
      scaleMaxByScale.set(point.scale_id, Number(point.value));
    }
  }

  const reviewByCycle = new Map(
    reviewRows.map((review) => [review.cycle_id, review]),
  );

  // Cycles worth showing: the ones the employee takes part in, plus any cycle
  // a goal or a shared review belongs to.
  const relevantCycles = cycleRows.filter(
    (cycle) =>
      participantRows.some((participant) => participant.cycle_id === cycle.id) ||
      goalRows.some((goal) => goal.cycle_id === cycle.id) ||
      reviewRows.some((review) => review.cycle_id === cycle.id),
  );

  if (relevantCycles.length === 0) {
    return (
      <div>
        <PageHeader title="My performance" description={DESCRIPTION} />
        <EmptyState
          title="No performance cycle yet"
          description="You are not part of a performance cycle at the moment. When one opens you will find your goals, your evidence and your review here."
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <PageHeader title="My performance" description={DESCRIPTION} />

      {relevantCycles.map((cycle) => {
        const cycleStatus = cycleStatusStyle(cycle.status);
        const cycleGoals = goalRows.filter((goal) => goal.cycle_id === cycle.id);
        const cycleEvidence = evidenceRows.filter(
          (item) => item.cycle_id === cycle.id,
        );
        const review = reviewByCycle.get(cycle.id);
        const reviewStatus = review ? reviewStatusStyle(review.status) : null;
        const participant = participantRows.find(
          (row) => row.cycle_id === cycle.id,
        );
        const scaleMax = cycle.rating_scale_id
          ? (scaleMaxByScale.get(cycle.rating_scale_id) ?? null)
          : null;
        const goalOptions: ComponentOption[] = cycleGoals.map((goal) => ({
          id: goal.id,
          label: goal.title,
        }));
        const competencyOptions: ComponentOption[] = (competencyRatings ?? [])
          .filter((rating) => rating.review_id === review?.id)
          .map((rating) => ({
            id: rating.competency_id,
            label: competencyNameById.get(rating.competency_id) ?? "Competency",
          }));
        const myGoalRatings = (goalRatings ?? []).filter(
          (rating) => rating.review_id === review?.id,
        );
        const myCompetencyRatings = (competencyRatings ?? []).filter(
          (rating) => rating.review_id === review?.id,
        );
        const cycleOpen = !["closed", "cancelled"].includes(cycle.status);

        return (
          <section key={cycle.id} className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{cycle.name}</h2>
              <Badge variant={cycleStatus.variant} className={cycleStatus.className}>
                {cycleStatus.label}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {formatDate(cycle.period_start)} – {formatDate(cycle.period_end)} ·{" "}
                {formatPercent(cycle.goal_weight_percent, 0)} goals ·{" "}
                {formatPercent(cycle.competency_weight_percent, 0)} competencies
              </span>
            </div>

            {participant && !participant.is_eligible ? (
              <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                You are recorded as excluded from this cycle
                {participant.exclusion_reason
                  ? `: ${participant.exclusion_reason}`
                  : "."}
              </p>
            ) : null}

            {/* Goals */}
            <Card>
              <CardHeader>
                <CardTitle>My goals</CardTitle>
                <CardDescription>
                  What was agreed for this cycle and how far each goal has got.
                  Progress updates cannot be deleted once recorded.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {cycleGoals.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No goals have been set for you in this cycle yet.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {cycleGoals.map((goal) => {
                      const goalStatus = goalStatusStyle(goal.status);
                      const updates = progressRows.filter(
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
                                {goal.due_date
                                  ? ` · due ${formatDate(goal.due_date)}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Badge
                                variant={goalStatus.variant}
                                className={goalStatus.className}
                              >
                                {goalStatus.label}
                              </Badge>
                              {cycleOpen && goal.status !== "withdrawn" ? (
                                <RecordProgressDialog
                                  goalId={goal.id}
                                  goalTitle={goal.title}
                                  currentProgress={goal.progress_percent}
                                />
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
              </CardContent>
            </Card>

            {/* Evidence */}
            <Card>
              <CardHeader>
                <CardTitle>My evidence</CardTitle>
                <CardDescription>
                  What you and your manager have recorded behind your goals. A
                  top rating cannot be finalised without the evidence this cycle
                  requires — {plural(cycle.min_evidence_items, "item")} at least.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3">
                  {cycleOpen ? (
                    <div className="flex flex-wrap gap-2">
                      <AddEvidenceDialog
                        cycleId={cycle.id}
                        employeeId={employeeId}
                        goals={goalOptions}
                        competencies={competencyOptions}
                        triggerLabel="Add my evidence"
                      />
                    </div>
                  ) : null}

                  {cycleEvidence.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nothing recorded yet for this cycle.
                    </p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {cycleEvidence.map((item) => (
                        <li key={item.id} className="px-3 py-2">
                          <p className="text-sm">
                            <span className="font-medium">{item.title}</span>{" "}
                            <span className="text-xs text-muted-foreground">
                              {formatDate(item.evidence_date)} · {item.evidence_type}
                              {item.goal_id
                                ? ` · ${goalTitleById.get(item.goal_id) ?? "a goal"}`
                                : item.competency_id
                                  ? ` · ${competencyNameById.get(item.competency_id) ?? "a competency"}`
                                  : ""}
                            </span>
                          </p>
                          {item.detail ? (
                            <p className="text-sm text-muted-foreground">
                              {item.detail}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Review */}
            <Card>
              <CardHeader>
                <CardTitle>My review</CardTitle>
                <CardDescription>
                  {review
                    ? "Your score, and exactly how it was produced."
                    : "A review becomes visible to you once your reviewer shares it."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!review ? (
                  <div className="grid gap-2">
                    <p className="text-sm">
                      Your review for this cycle has not been shared with you
                      yet.
                    </p>
                    <p className="text-sm text-muted-foreground">
                      That is deliberate: until a reviewer shares it, a review is
                      still being worked on and is not yet a statement about you,
                      so nothing about it is shown here — not a score, not a
                      draft, not a partial rating. When it is shared you will see
                      the score and the full breakdown of how it was reached.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-6">
                    <div className="flex flex-wrap items-center gap-2">
                      {reviewStatus ? (
                        <Badge
                          variant={reviewStatus.variant}
                          className={reviewStatus.className}
                        >
                          {reviewStatus.label}
                        </Badge>
                      ) : null}
                      <span className="text-sm text-muted-foreground">
                        Shared {formatDateTime(review.shared_at)}
                        {review.acknowledged_at
                          ? ` · acknowledged ${formatDateTime(review.acknowledged_at)}`
                          : ""}
                      </span>
                      <Button asChild variant="ghost" size="xs">
                        <Link href={`/performance/reviews/${review.id}`}>
                          Open the full review
                        </Link>
                      </Button>
                    </div>

                    <ScoreComparison
                      calculatedScore={review.calculated_score}
                      calibratedScore={review.calibrated_score}
                      finalScore={review.final_score}
                      finalRatingLabel={review.final_rating_label}
                      adjustments={[]}
                    />

                    <section className="grid gap-2">
                      <h3 className="text-sm font-medium">
                        How this score was calculated
                      </h3>
                      <ScoreExplanation
                        reviewId={review.id}
                        calculatedScore={review.calculated_score}
                        goalScore={review.goal_score}
                        competencyScore={review.competency_score}
                        goalWeightPercent={cycle.goal_weight_percent}
                        competencyWeightPercent={cycle.competency_weight_percent}
                        minEvidenceItems={cycle.min_evidence_items}
                        audience="employee"
                      />
                    </section>

                    <section className="grid gap-2">
                      <h3 className="text-sm font-medium">Ratings</h3>
                      <div className="overflow-x-auto rounded-lg border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Component</TableHead>
                              <TableHead className="text-right">
                                Your rating
                              </TableHead>
                              <TableHead className="text-right">
                                Reviewer&rsquo;s rating
                              </TableHead>
                              <TableHead>Reviewer&rsquo;s comment</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {myGoalRatings.map((rating) => (
                              <TableRow key={rating.id}>
                                <TableCell className="font-medium">
                                  {goalTitleById.get(rating.goal_id) ?? "Goal"}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap tabular-nums">
                                  {formatRating(rating.self_score, scaleMax)}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap tabular-nums">
                                  {formatRating(rating.manager_score, scaleMax)}
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  {rating.manager_comment ?? "—"}
                                </TableCell>
                              </TableRow>
                            ))}
                            {myCompetencyRatings.map((rating) => (
                              <TableRow key={rating.id}>
                                <TableCell className="font-medium">
                                  {competencyNameById.get(rating.competency_id) ??
                                    "Competency"}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap tabular-nums">
                                  {formatRating(rating.self_score, scaleMax)}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap tabular-nums">
                                  {formatRating(rating.manager_score, scaleMax)}
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  {rating.manager_comment ?? "—"}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </section>

                    {review.manager_comment ? (
                      <section className="grid gap-1">
                        <h3 className="text-sm font-medium">
                          Your reviewer&rsquo;s summary
                        </h3>
                        <p className="rounded-md border p-3 text-sm whitespace-pre-line">
                          {review.manager_comment}
                        </p>
                      </section>
                    ) : null}

                    {review.employee_acknowledgement ? (
                      <section className="grid gap-1">
                        <h3 className="text-sm font-medium">What you said</h3>
                        <p className="rounded-md border p-3 text-sm whitespace-pre-line">
                          {review.employee_acknowledgement}
                        </p>
                      </section>
                    ) : null}

                    {review.status === "shared" ? (
                      <div className="flex flex-wrap gap-2">
                        <AcknowledgeReviewButton reviewId={review.id} />
                      </div>
                    ) : null}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>
        );
      })}
    </div>
  );
}
