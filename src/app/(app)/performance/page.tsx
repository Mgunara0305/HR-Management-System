import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  calibrationStatusStyle,
  cycleStatusStyle,
  formatDate,
  formatPercent,
  plural,
  REVIEW_STATUS_ORDER,
  reviewStatusStyle,
  todayIso,
} from "@/domains/performance/format";
import { NewCycleDialog, type RatingScaleOption } from "./cycle-forms";

export const metadata: Metadata = { title: "Performance" };

/** Cycles that are still being worked on, newest period first. */
const LIVE_CYCLE_STATUSES = [
  "draft",
  "goal_setting",
  "self_assessment",
  "manager_review",
  "calibration",
];

interface OutstandingAction {
  key: string;
  count: number;
  /** The thing being counted, so the line reads as a sentence. */
  noun: string;
  label: string;
  detail: string;
  href?: string;
  urgent?: boolean;
}

function DueDate({ label, value }: { label: string; value: string | null }) {
  if (!value) {
    return (
      <span className="text-xs text-muted-foreground">
        {label} not set
      </span>
    );
  }
  const overdue = value < todayIso();
  return (
    <span
      className={`text-xs ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}
    >
      {label} {formatDate(value)}
      {overdue ? " (passed)" : ""}
    </span>
  );
}

export default async function PerformancePage() {
  const ctx = await requirePermission(PERMISSIONS.PERFORMANCE_READ);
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
  const canCalibrate = ctx.permissions.has(PERMISSIONS.PERFORMANCE_CALIBRATE);
  const supabase = await getServerSupabase();

  const { data: cycles } = await supabase
    .from("performance_cycles")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("period_start", { ascending: false })
    .limit(50);

  const cycleRows = cycles ?? [];
  const cycleIds = cycleRows.map((cycle) => cycle.id);
  const liveCycleIds = cycleRows
    .filter((cycle) => LIVE_CYCLE_STATUSES.includes(cycle.status))
    .map((cycle) => cycle.id);

  const [
    { data: reviews },
    { data: participants },
    { data: goals },
    { data: sessions },
    { data: plans },
    { data: scales },
  ] = await Promise.all([
    cycleIds.length > 0
      ? supabase
          .from("performance_reviews")
          .select(
            "id, cycle_id, employee_id, status, calculated_score, calibrated_score, final_score",
          )
          .in("cycle_id", cycleIds)
      : Promise.resolve({ data: [] }),
    cycleIds.length > 0
      ? supabase
          .from("performance_cycle_participants")
          .select("cycle_id, employee_id, is_eligible")
          .in("cycle_id", cycleIds)
      : Promise.resolve({ data: [] }),
    liveCycleIds.length > 0
      ? supabase
          .from("employee_goals")
          .select("id, cycle_id, status")
          .in("cycle_id", liveCycleIds)
      : Promise.resolve({ data: [] }),
    cycleIds.length > 0
      ? supabase
          .from("calibration_sessions")
          .select("id, cycle_id, name, status, comparison_basis, scheduled_for")
          .in("cycle_id", cycleIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("improvement_plans")
      .select("id, employee_id, status, start_date, end_date")
      .eq("company_id", activeCompany.id)
      .in("status", ["draft", "active", "extended"]),
    canManage
      ? supabase
          .from("rating_scales")
          .select("id, code, name, company_id, is_archived")
          .eq("is_archived", false)
          .order("name")
      : Promise.resolve({ data: [] }),
  ]);

  const reviewRows = reviews ?? [];
  const participantRows = participants ?? [];
  const goalRows = goals ?? [];
  const sessionRows = sessions ?? [];
  const planRows = plans ?? [];

  const cycleById = new Map(cycleRows.map((cycle) => [cycle.id, cycle]));
  const participantCount = new Map<string, number>();
  for (const participant of participantRows) {
    participantCount.set(
      participant.cycle_id,
      (participantCount.get(participant.cycle_id) ?? 0) + 1,
    );
  }

  // Review counts per cycle, grouped once. The old row body filtered every
  // review in the company per cycle, then filtered that result again for the
  // finalised count — two full scans a row.
  const reviewsByCycle = new Map<string, number>();
  const finalisedByCycle = new Map<string, number>();
  for (const review of reviewRows) {
    reviewsByCycle.set(
      review.cycle_id,
      (reviewsByCycle.get(review.cycle_id) ?? 0) + 1,
    );
    if (review.status === "finalised") {
      finalisedByCycle.set(
        review.cycle_id,
        (finalisedByCycle.get(review.cycle_id) ?? 0) + 1,
      );
    }
  }

  const cycleTableRows = cycleRows.map((cycle) => ({
    cycle,
    status: cycleStatusStyle(cycle.status),
    participants: participantCount.get(cycle.id) ?? 0,
    reviewCount: reviewsByCycle.get(cycle.id) ?? 0,
    finalised: finalisedByCycle.get(cycle.id) ?? 0,
  }));

  // Review roll-up across every live cycle, by the status the review is in.
  const liveReviews = reviewRows.filter((review) =>
    liveCycleIds.includes(review.cycle_id),
  );
  const statusCounts = new Map<string, number>();
  for (const review of liveReviews) {
    statusCounts.set(review.status, (statusCounts.get(review.status) ?? 0) + 1);
  }

  // Outstanding actions: each is a count of records in a state that needs a
  // person to act, not a judgement about anyone.
  const notScored = liveReviews.filter(
    (review) => review.status === "manager_review" && review.calculated_score === null,
  );
  const awaitingCalibration = liveReviews.filter((review) => {
    const cycle = cycleById.get(review.cycle_id);
    return (
      cycle?.require_calibration === true &&
      review.calculated_score !== null &&
      review.calibrated_score === null
    );
  });
  const readyToShare = liveReviews.filter((review) => {
    const cycle = cycleById.get(review.cycle_id);
    const calibrationSatisfied =
      cycle?.require_calibration !== true || review.calibrated_score !== null;
    return (
      review.calculated_score !== null &&
      calibrationSatisfied &&
      ["manager_review", "awaiting_calibration", "calibrated"].includes(review.status)
    );
  });
  const awaitingAcknowledgement = liveReviews.filter(
    (review) => review.status === "shared",
  );
  const readyToFinalise = liveReviews.filter((review) =>
    ["calibrated", "acknowledged"].includes(review.status),
  );
  const unagreedGoals = goalRows.filter((goal) => goal.status === "draft");
  const overduePlans = planRows.filter(
    (plan) =>
      ["active", "extended"].includes(plan.status) && plan.end_date < todayIso(),
  );
  const openSessions = sessionRows.filter((session) =>
    ["draft", "in_progress"].includes(session.status),
  );

  const outstanding: OutstandingAction[] = [
    {
      key: "not-scored",
      count: notScored.length,
      noun: "review",
      label: "rated but not scored",
      detail:
        "Manager ratings are recorded but the score has not been calculated from them yet.",
    },
    {
      key: "awaiting-calibration",
      count: awaitingCalibration.length,
      noun: "review",
      label: "awaiting calibration",
      detail:
        "These cycles require calibration before a review can be finalised.",
      urgent: true,
    },
    {
      key: "ready-to-share",
      count: readyToShare.length,
      noun: "review",
      label: "ready to share with the employee",
      detail:
        "Scored, and calibrated where the cycle requires it. Until a review is shared the employee cannot see it at all.",
    },
    {
      key: "awaiting-acknowledgement",
      count: awaitingAcknowledgement.length,
      noun: "review",
      label: "awaiting the employee's acknowledgement",
      detail: "Shared with the employee and waiting for their response.",
    },
    {
      key: "ready-to-finalise",
      count: readyToFinalise.length,
      noun: "review",
      label: "ready to finalise",
      detail:
        "Finalising is refused unless every goal is rated and top ratings carry the required evidence.",
    },
    {
      key: "unagreed-goals",
      count: unagreedGoals.length,
      noun: "goal",
      label: "still in draft",
      detail:
        "A draft goal is not counted at finalisation. Agree it with the employee or withdraw it.",
    },
    {
      key: "overdue-plans",
      count: overduePlans.length,
      noun: "improvement plan",
      label: "past its end date",
      detail:
        "An improvement plan that has run its course needs closing with a written outcome.",
      href: "/performance/improvement-plans",
      urgent: true,
    },
  ].filter((action) => action.count > 0);

  const scaleOptions: RatingScaleOption[] = (scales ?? [])
    .filter((scale) => scale.company_id === null || scale.company_id === activeCompany.id)
    .map((scale) => ({
      id: scale.id,
      label: `${scale.code} — ${scale.name}${scale.company_id === null ? " (group)" : ""}`,
      points:
        "The scale's own points and their labels are used everywhere ratings are given.",
    }));

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Performance"
        description={`Cycles, reviews, calibration and improvement plans for ${activeCompany.name}. Every score shown in this module is produced and explained by the database.`}
      >
        <Button asChild variant="outline">
          <Link href="/performance/improvement-plans">Improvement plans</Link>
        </Button>
        {canManage ? (
          <NewCycleDialog companyId={activeCompany.id} scales={scaleOptions} />
        ) : null}
      </PageHeader>

      {cycleRows.length === 0 ? (
        <EmptyState
          title="No performance cycles"
          description={
            canManage
              ? "Create a cycle to set the period being reviewed, the rating scale, the weighting between goals and competencies, and the evidence and calibration a review must satisfy."
              : "No performance cycle has been set up for this company yet."
          }
        />
      ) : (
        <>
          {/* Cycles */}
          <Card>
            <CardHeader>
              <CardTitle>Cycles</CardTitle>
              <CardDescription>
                The period each cycle covers, the stage it has reached, and the
                dates it is working towards.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={[
                  {
                    key: "cycle",
                    header: "Cycle",
                    hideLabelInCard: true,
                    cell: (r) => (
                      <>
                        <Link
                          href={`/performance/cycles/${r.cycle.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {r.cycle.name}
                        </Link>
                        <span className="block font-mono text-xs text-muted-foreground">
                          {r.cycle.code}
                        </span>
                      </>
                    ),
                  },
                  {
                    key: "period",
                    header: "Period",
                    cell: (r) => (
                      <span className="whitespace-nowrap">
                        {formatDate(r.cycle.period_start)} –{" "}
                        {formatDate(r.cycle.period_end)}
                      </span>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    cell: (r) => <StatusBadge {...r.status} />,
                  },
                  {
                    key: "weighting",
                    header: "Weighting",
                    hideOnMobile: true,
                    cell: (r) => (
                      <span className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatPercent(r.cycle.goal_weight_percent, 0)} goals ·{" "}
                        {formatPercent(r.cycle.competency_weight_percent, 0)}{" "}
                        competencies
                      </span>
                    ),
                  },
                  {
                    key: "participants",
                    header: "Participants",
                    align: "right",
                    cell: (r) => (
                      <span className="tabular-nums">{r.participants}</span>
                    ),
                  },
                  {
                    key: "reviews",
                    header: "Reviews",
                    align: "right",
                    cell: (r) => (
                      <span className="tabular-nums">
                        {r.finalised}/{r.reviewCount}
                      </span>
                    ),
                  },
                  {
                    key: "due_dates",
                    header: "Due dates",
                    hideOnMobile: true,
                    cell: (r) => (
                      <div className="grid gap-0.5">
                        <DueDate
                          label="Self-assessment"
                          value={r.cycle.self_assessment_due}
                        />
                        <DueDate
                          label="Manager review"
                          value={r.cycle.manager_review_due}
                        />
                        <DueDate
                          label="Calibration"
                          value={r.cycle.calibration_due}
                        />
                      </div>
                    ),
                  },
                  {
                    key: "open",
                    header: "Open",
                    align: "right",
                    hideLabelInCard: true,
                    cell: (r) => (
                      <Button asChild variant="outline" size="xs">
                        <Link href={`/performance/cycles/${r.cycle.id}`}>
                          Open
                        </Link>
                      </Button>
                    ),
                  },
                ]}
                rows={cycleTableRows}
                rowKey={(r) => r.cycle.id}
                params={{
                  page: 1,
                  pageSize: Math.max(cycleTableRows.length, 1),
                  query: "",
                  sort: null,
                  direction: "asc",
                }}
                searchParams={undefined}
                pathname="/performance"
                total={cycleTableRows.length}
                caption="Performance cycles"
                emptyTitle="No cycles"
                emptyDescription="No performance cycle has been set up for this company yet."
              />
            </CardContent>
          </Card>

          {/* Review completion */}
          <Card>
            <CardHeader>
              <CardTitle>Review completion</CardTitle>
              <CardDescription>
                Every review in a cycle that is still running, counted by the
                stage it has reached.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {liveReviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No reviews exist in a running cycle. Add participants to a
                  cycle to open their reviews.
                </p>
              ) : (
                <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {REVIEW_STATUS_ORDER.filter(
                    (status) => (statusCounts.get(status) ?? 0) > 0,
                  ).map((status) => {
                    const style = reviewStatusStyle(status);
                    return (
                      <div key={status} className="rounded-md border p-3">
                        <dt className="text-xs text-muted-foreground">
                          <StatusBadge {...style} />
                        </dt>
                        <dd className="mt-1 text-lg font-semibold tabular-nums">
                          {statusCounts.get(status) ?? 0}
                        </dd>
                      </div>
                    );
                  })}
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      <Badge variant="outline">All reviews</Badge>
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">
                      {liveReviews.length}
                    </dd>
                  </div>
                </dl>
              )}
            </CardContent>
          </Card>

          {/* Outstanding actions */}
          <Card>
            <CardHeader>
              <CardTitle>Outstanding actions</CardTitle>
              <CardDescription>
                What is waiting on someone. Nothing here is a judgement about a
                person — each line counts records in a state that needs work.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {outstanding.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing outstanding in the cycles you can see.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {outstanding.map((action) => (
                    <li
                      key={action.key}
                      className="flex flex-wrap items-start justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          {action.urgent ? (
                            <AlertTriangle
                              className="size-4 shrink-0 text-destructive"
                              aria-hidden
                            />
                          ) : null}
                          {plural(action.count, action.noun)} {action.label}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {action.detail}
                        </p>
                      </div>
                      {action.href ? (
                        <Button asChild variant="outline" size="xs">
                          <Link href={action.href}>Open</Link>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Calibration sessions */}
          {canCalibrate || canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>Calibration sessions</CardTitle>
                <CardDescription>
                  Panels comparing people on a stated basis. Sessions are
                  created from the cycle they belong to.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {sessionRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No calibration session has been opened for these cycles.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {sessionRows.map((session) => {
                      const style = calibrationStatusStyle(session.status);
                      const cycle = cycleById.get(session.cycle_id);
                      return (
                        <li
                          key={session.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{session.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {cycle ? `${cycle.code} · ` : ""}compared by{" "}
                              {session.comparison_basis}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge {...style} />
                            <Button asChild variant="outline" size="xs">
                              <Link
                                href={`/performance/calibration/${session.id}`}
                              >
                                Open
                              </Link>
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {openSessions.length > 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    {plural(openSessions.length, "session")} still open.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
