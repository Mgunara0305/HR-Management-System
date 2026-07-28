import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/permissions";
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
import {
  calibrationStatusStyle,
  cycleStatusStyle,
  formatDate,
  formatPercent,
  formatScore,
  plural,
  reviewStatusStyle,
  todayIso,
} from "@/domains/performance/format";
import {
  AddParticipantsDialog,
  CycleStageActions,
  NewCalibrationSessionDialog,
  type EmployeeOption,
  type LookupOption,
} from "./cycle-actions";

export const metadata: Metadata = { title: "Performance cycle" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function Setting({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value}</dd>
      {detail ? (
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      ) : null}
    </div>
  );
}

export default async function PerformanceCyclePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.PERFORMANCE_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: cycle } = await supabase
    .from("performance_cycles")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides cycles outside the caller's company scope; treat them as missing.
  if (!cycle) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.PERFORMANCE_MANAGE);
  const canCalibrate = ctx.permissions.has(PERMISSIONS.PERFORMANCE_CALIBRATE);

  const [
    { data: scale },
    { data: scalePoints },
    { data: participants },
    { data: reviews },
    { data: goals },
    { data: sessions },
  ] = await Promise.all([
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
      .from("performance_cycle_participants")
      .select("*")
      .eq("cycle_id", cycle.id),
    supabase
      .from("performance_reviews")
      .select("*")
      .eq("cycle_id", cycle.id),
    supabase
      .from("employee_goals")
      .select("id, employee_id, status, weight")
      .eq("cycle_id", cycle.id),
    supabase
      .from("calibration_sessions")
      .select("*")
      .eq("cycle_id", cycle.id)
      .order("created_at", { ascending: false }),
  ]);

  const participantRows = participants ?? [];
  const reviewRows = reviews ?? [];
  const goalRows = goals ?? [];
  const sessionRows = sessions ?? [];
  const pointRows = scalePoints ?? [];

  const employeeIds = [
    ...new Set([
      ...participantRows.map((participant) => participant.employee_id),
      ...participantRows
        .map((participant) => participant.reviewer_employee_id)
        .filter((value): value is string => value !== null),
      ...reviewRows.map((review) => review.employee_id),
    ]),
  ];

  const [{ data: employees }, { data: companyEmployees }, { data: departments }, { data: grades }] =
    await Promise.all([
      employeeIds.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in("id", employeeIds)
        : Promise.resolve({ data: [] }),
      canManage || canCalibrate
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .eq("company_id", cycle.company_id)
            .eq("record_status", "active")
            .order("surname")
            .limit(500)
        : Promise.resolve({ data: [] }),
      canCalibrate
        ? supabase
            .from("departments")
            .select("id, name")
            .eq("company_id", cycle.company_id)
            .order("name")
        : Promise.resolve({ data: [] }),
      canCalibrate
        ? supabase.from("job_grades").select("id, code, name").order("code")
        : Promise.resolve({ data: [] }),
    ]);

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const numberById = new Map(
    (employees ?? []).map((employee) => [employee.id, employee.employee_number]),
  );
  const reviewByEmployee = new Map(
    reviewRows.map((review) => [review.employee_id, review]),
  );
  const goalCount = new Map<string, number>();
  for (const goal of goalRows) {
    if (goal.status === "draft" || goal.status === "withdrawn") continue;
    goalCount.set(goal.employee_id, (goalCount.get(goal.employee_id) ?? 0) + 1);
  }

  const participantIds = new Set(
    participantRows.map((participant) => participant.employee_id),
  );
  const addableEmployees: EmployeeOption[] = (companyEmployees ?? [])
    .filter((employee) => !participantIds.has(employee.id))
    .map((employee) => ({
      id: employee.id,
      name: employeeDisplayName(employee),
      employeeNumber: employee.employee_number,
      jobTitle: null,
    }));
  const panelEmployees: EmployeeOption[] = (companyEmployees ?? []).map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee),
    employeeNumber: employee.employee_number,
    jobTitle: null,
  }));
  const departmentOptions: LookupOption[] = (departments ?? []).map((department) => ({
    id: department.id,
    label: department.name,
  }));
  const gradeOptions: LookupOption[] = (grades ?? []).map((grade) => ({
    id: grade.id,
    label: `${grade.code} — ${grade.name}`,
  }));

  const status = cycleStatusStyle(cycle.status);
  const topPoint = pointRows.reduce<{ value: number; label: string } | null>(
    (highest, point) =>
      highest === null || Number(point.value) > highest.value
        ? { value: Number(point.value), label: point.label }
        : highest,
    null,
  );

  return (
    <div>
      <PageHeader
        title={cycle.name}
        description={`${cycle.code} · ${formatDate(cycle.period_start)} – ${formatDate(
          cycle.period_end,
        )}`}
      >
        <Button asChild variant="ghost">
          <Link href="/performance">← All cycles</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">{cycle.cycle_type.replaceAll("_", " ")}</Badge>
        <span className="text-sm text-muted-foreground">
          {plural(participantRows.length, "participant")} ·{" "}
          {plural(reviewRows.length, "review")}
        </span>
      </div>

      {canManage ? (
        <div className="mb-6 flex flex-wrap gap-2">
          <CycleStageActions
            cycleId={cycle.id}
            status={cycle.status}
            allowSelfAssessment={cycle.allow_self_assessment}
          />
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Weighting and fairness settings */}
        <Card>
          <CardHeader>
            <CardTitle>How this cycle scores people</CardTitle>
            <CardDescription>
              These settings decide what a score means and what has to be true
              before a review can be finalised. The database enforces every one
              of them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Setting
                label="Goal weighting"
                value={formatPercent(cycle.goal_weight_percent, 0)}
                detail="Share of the score carried by goals, split between them by their own weights."
              />
              <Setting
                label="Competency weighting"
                value={formatPercent(cycle.competency_weight_percent, 0)}
                detail="Share of the score carried by competencies."
              />
              <Setting
                label="Rating scale"
                value={scale ? `${scale.code} — ${scale.name}` : "Not set"}
                detail={
                  scale?.description ??
                  "Ratings are given as points on this scale, never as a number typed in free."
                }
              />
              <Setting
                label="Evidence for top ratings"
                value={
                  cycle.require_evidence_for_top_ratings ? "Required" : "Not required"
                }
                detail={
                  cycle.require_evidence_for_top_ratings
                    ? `A top rating${topPoint ? ` (${topPoint.label})` : ""} must carry at least ${plural(
                        cycle.min_evidence_items,
                        "evidence item",
                      )} or finalisation is refused.`
                    : "Top ratings can be finalised without recorded evidence in this cycle."
                }
              />
              <Setting
                label="Minimum evidence items"
                value={String(cycle.min_evidence_items)}
                detail="Counted from the evidence recorded against the goal or competency."
              />
              <Setting
                label="Calibration"
                value={cycle.require_calibration ? "Required" : "Not required"}
                detail={
                  cycle.require_calibration
                    ? "A review cannot be finalised until a panel has calibrated it."
                    : "Reviews may be finalised without going through a calibration panel."
                }
              />
              <Setting
                label="Self-assessment"
                value={cycle.allow_self_assessment ? "Allowed" : "Not used"}
                detail="Self scores sit beside the manager's; only the manager's score is scored."
              />
              <Setting
                label="Self-assessment due"
                value={formatDate(cycle.self_assessment_due)}
                detail={
                  cycle.self_assessment_due && cycle.self_assessment_due < todayIso()
                    ? "This date has passed."
                    : undefined
                }
              />
              <Setting
                label="Manager review due"
                value={formatDate(cycle.manager_review_due)}
                detail={
                  cycle.manager_review_due && cycle.manager_review_due < todayIso()
                    ? "This date has passed."
                    : undefined
                }
              />
              <Setting
                label="Calibration due"
                value={formatDate(cycle.calibration_due)}
                detail={
                  cycle.calibration_due && cycle.calibration_due < todayIso()
                    ? "This date has passed."
                    : undefined
                }
              />
            </dl>
          </CardContent>
        </Card>

        {/* Rating scale */}
        <Card>
          <CardHeader>
            <CardTitle>Rating scale in use</CardTitle>
            <CardDescription>
              The points a rater can choose, in the words this organisation uses
              for them. Ratings outside this scale are rejected by the database.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {pointRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                This cycle has no rating scale attached, so no rating can be
                given against it.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20 text-right">Value</TableHead>
                      <TableHead>Label</TableHead>
                      <TableHead>Means</TableHead>
                      <TableHead>Evidence expected</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pointRows.map((point) => (
                      <TableRow key={point.id}>
                        <TableCell className="text-right tabular-nums">
                          {formatScore(point.value, 0)}
                        </TableCell>
                        <TableCell className="font-medium">{point.label}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {point.description ?? "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {point.evidence_expectation ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Participants */}
        <Card>
          <CardHeader>
            <CardTitle>Participants</CardTitle>
            <CardDescription>
              Everyone in this cycle, the reviewer recorded for them, and where
              their review has got to.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canManage ? (
                <div className="flex flex-wrap gap-2">
                  <AddParticipantsDialog
                    cycleId={cycle.id}
                    employees={addableEmployees}
                  />
                </div>
              ) : null}

              {participantRows.length === 0 ? (
                <EmptyState
                  title="No participants yet"
                  description={
                    canManage
                      ? "Add the employees this cycle covers. A review is opened for each of them."
                      : "Nobody has been added to this cycle yet."
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Reviewer</TableHead>
                        <TableHead>Review status</TableHead>
                        <TableHead className="text-right">Goals rated on</TableHead>
                        <TableHead className="text-right">Calculated</TableHead>
                        <TableHead className="text-right">Calibrated</TableHead>
                        <TableHead className="text-right">Final</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {participantRows.map((participant) => {
                        const review = reviewByEmployee.get(participant.employee_id);
                        const reviewStatus = reviewStatusStyle(
                          review?.status ?? "not_started",
                        );
                        return (
                          <TableRow key={participant.id}>
                            <TableCell>
                              <span className="font-medium">
                                {nameById.get(participant.employee_id) ??
                                  "Not visible to you"}
                              </span>
                              <span className="block font-mono text-xs text-muted-foreground">
                                {numberById.get(participant.employee_id) ?? "—"}
                              </span>
                              {!participant.is_eligible ? (
                                <span className="text-xs text-muted-foreground">
                                  Excluded
                                  {participant.exclusion_reason
                                    ? `: ${participant.exclusion_reason}`
                                    : ""}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {participant.reviewer_employee_id
                                ? (nameById.get(participant.reviewer_employee_id) ??
                                  "Not visible to you")
                                : "No reviewer recorded"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={reviewStatus.variant}
                                className={reviewStatus.className}
                              >
                                {reviewStatus.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {goalCount.get(participant.employee_id) ?? 0}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatScore(review?.calculated_score ?? null)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatScore(review?.calibrated_score ?? null)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatScore(review?.final_score ?? null)}
                              {review?.final_rating_label ? (
                                <span className="block text-xs text-muted-foreground">
                                  {review.final_rating_label}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              {review ? (
                                <Button asChild variant="outline" size="xs">
                                  <Link href={`/performance/reviews/${review.id}`}>
                                    Open
                                  </Link>
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  No review
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Calibration */}
        {canCalibrate || canManage ? (
          <Card>
            <CardHeader>
              <CardTitle>Calibration sessions</CardTitle>
              <CardDescription>
                {cycle.require_calibration
                  ? "This cycle requires calibration: a review cannot be finalised until a panel has set its score."
                  : "This cycle does not require calibration, but a panel may still review scores together."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3">
                {canCalibrate ? (
                  <div className="flex flex-wrap gap-2">
                    <NewCalibrationSessionDialog
                      cycleId={cycle.id}
                      departments={departmentOptions}
                      grades={gradeOptions}
                      employees={panelEmployees}
                    />
                  </div>
                ) : null}

                {sessionRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No calibration session has been opened for this cycle.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {sessionRows.map((session) => {
                      const sessionStatus = calibrationStatusStyle(session.status);
                      return (
                        <li
                          key={session.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{session.name}</p>
                            <p className="text-sm text-muted-foreground">
                              Compared by {session.comparison_basis}
                              {session.scheduled_for
                                ? ` · scheduled ${formatDate(session.scheduled_for)}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={sessionStatus.variant}
                              className={sessionStatus.className}
                            >
                              {sessionStatus.label}
                            </Badge>
                            <Button asChild variant="outline" size="xs">
                              <Link href={`/performance/calibration/${session.id}`}>
                                Open
                              </Link>
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
