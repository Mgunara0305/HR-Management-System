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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  calibrationStatusStyle,
  formatDate,
  formatDateTime,
  formatScore,
  plural,
  reviewStatusStyle,
} from "@/domains/performance/format";
import {
  AddPanellistDialog,
  AdjustScoreDialog,
  CloseSessionDialog,
  type PanelEmployeeOption,
} from "./calibration-actions";

export const metadata: Metadata = { title: "Calibration session" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const BASIS_DESCRIPTIONS: Record<string, string> = {
  department: "Everyone compared here works in the same department.",
  grade: "Everyone compared here sits at the same job grade.",
  position: "Everyone compared here holds the same position.",
  function: "Everyone compared here works in the same function.",
  company: "Everyone in the company is compared together.",
  other: "A basis recorded outside the standard list — see the session notes.",
};

export default async function CalibrationSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The session row is the boundary. RLS admits only calibration and
  // performance-management holders, so an app-level permission gate here would
  // lock out people the database is willing to let in.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: session } = await supabase
    .from("calibration_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // Calibration is restricted: RLS hides the session from anyone without
  // calibration or performance management rights in that company.
  if (!session) notFound();

  const canCalibrate = ctx.permissions.has(PERMISSIONS.PERFORMANCE_CALIBRATE);
  const open = session.status === "draft" || session.status === "in_progress";

  const [
    { data: cycle },
    { data: panellists },
    { data: reviews },
    { data: adjustments },
    { data: department },
    { data: grade },
  ] = await Promise.all([
    supabase
      .from("performance_cycles")
      .select("*")
      .eq("id", session.cycle_id)
      .maybeSingle(),
    supabase
      .from("calibration_participants")
      .select("*")
      .eq("session_id", session.id),
    supabase
      .from("performance_reviews")
      .select("*")
      .eq("cycle_id", session.cycle_id),
    supabase
      .from("calibration_adjustments")
      .select("*")
      .eq("session_id", session.id)
      .order("adjusted_at", { ascending: false }),
    session.department_id
      ? supabase
          .from("departments")
          .select("id, name")
          .eq("id", session.department_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    session.grade_id
      ? supabase
          .from("job_grades")
          .select("id, code, name")
          .eq("id", session.grade_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const reviewRows = reviews ?? [];
  const panellistRows = panellists ?? [];
  const adjustmentRows = adjustments ?? [];

  const employeeIds = [
    ...new Set([
      ...reviewRows.map((review) => review.employee_id),
      ...panellistRows.map((panellist) => panellist.employee_id),
      ...(session.facilitator_employee_id ? [session.facilitator_employee_id] : []),
    ]),
  ];

  const [{ data: employees }, { data: assignments }, { data: companyEmployees }] =
    await Promise.all([
      employeeIds.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in("id", employeeIds)
        : Promise.resolve({ data: [] }),
      reviewRows.length > 0
        ? supabase
            .from("employee_assignments")
            .select("employee_id, department_id, job_grade_id, job_title")
            .in(
              "employee_id",
              reviewRows.map((review) => review.employee_id),
            )
            .is("effective_to", null)
        : Promise.resolve({ data: [] }),
      canCalibrate
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name")
            .eq("company_id", session.company_id)
            .eq("record_status", "active")
            .order("surname")
            .limit(500)
        : Promise.resolve({ data: [] }),
    ]);

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const numberById = new Map(
    (employees ?? []).map((employee) => [employee.id, employee.employee_number]),
  );
  const assignmentByEmployee = new Map(
    (assignments ?? []).map((assignment) => [assignment.employee_id, assignment]),
  );

  // The comparison basis is not decoration: it decides who appears in the
  // panel's list, so people in different departments or grades are not ranked
  // against each other by accident.
  const inScope = reviewRows.filter((review) => {
    const assignment = assignmentByEmployee.get(review.employee_id);
    if (session.department_id && assignment?.department_id !== session.department_id) {
      return false;
    }
    if (session.grade_id && assignment?.job_grade_id !== session.grade_id) {
      return false;
    }
    return true;
  });

  // Highest calculated score first: the panel compares the spread, and this is
  // an ordering of scores the database produced, not a ranking invented here.
  const ordered = [...inScope].sort(
    (a, b) => Number(b.calculated_score ?? -1) - Number(a.calculated_score ?? -1),
  );

  // Newest adjustment per review: the rows arrive most recent first, so the
  // first one seen for a review is the one that currently stands.
  const adjustmentByReview = new Map<string, (typeof adjustmentRows)[number]>();
  for (const adjustment of adjustmentRows) {
    if (!adjustmentByReview.has(adjustment.review_id)) {
      adjustmentByReview.set(adjustment.review_id, adjustment);
    }
  }
  const panelOptions: PanelEmployeeOption[] = (companyEmployees ?? []).map(
    (employee) => ({ id: employee.id, name: employeeDisplayName(employee) }),
  );

  const status = calibrationStatusStyle(session.status);
  const scored = ordered.filter((review) => review.calculated_score !== null);
  const calibrated = ordered.filter((review) => review.calibrated_score !== null);

  return (
    <div>
      <PageHeader
        title={session.name}
        description={
          cycle
            ? `${cycle.name} (${cycle.code}) · ${formatDate(cycle.period_start)} – ${formatDate(
                cycle.period_end,
              )}`
            : "Cycle unavailable"
        }
      >
        <Button asChild variant="ghost">
          <Link href={`/performance/cycles/${session.cycle_id}`}>← Cycle</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">Compared by {session.comparison_basis}</Badge>
        <span className="text-sm text-muted-foreground">
          {plural(ordered.length, "review")} in scope · {scored.length} scored ·{" "}
          {calibrated.length} adjusted
        </span>
      </div>

      {canCalibrate && open ? (
        <div className="mb-6 flex flex-wrap gap-2">
          <CloseSessionDialog sessionId={session.id} />
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Basis */}
        <Card>
          <CardHeader>
            <CardTitle>What is being compared</CardTitle>
            <CardDescription>
              The basis on which this group was put together, recorded so the
              comparison can be judged later.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Comparison basis</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  {session.comparison_basis}
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {BASIS_DESCRIPTIONS[session.comparison_basis] ??
                    "Recorded with the session."}
                </p>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Department scope</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  {department?.name ?? "Not scoped to a department"}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Grade scope</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  {grade ? `${grade.code} — ${grade.name}` : "Not scoped to a grade"}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Facilitator</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  {session.facilitator_employee_id
                    ? (nameById.get(session.facilitator_employee_id) ??
                      "Not visible to you")
                    : "Not recorded"}
                </dd>
                {session.scheduled_for ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Scheduled {formatDateTime(session.scheduled_for)}
                  </p>
                ) : null}
              </div>
            </dl>
            {session.notes ? (
              <p className="mt-3 rounded-md border p-3 text-sm">{session.notes}</p>
            ) : null}
            {session.completed_at ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Completed {formatDateTime(session.completed_at)}.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Panel */}
        <Card>
          <CardHeader>
            <CardTitle>Panel</CardTitle>
            <CardDescription>
              Who took part in this calibration.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {canCalibrate && open ? (
                <div className="flex flex-wrap gap-2">
                  <AddPanellistDialog
                    sessionId={session.id}
                    employees={panelOptions}
                  />
                </div>
              ) : null}
              {panellistRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nobody has been recorded on this panel yet.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {panellistRows.map((panellist) => (
                    <li
                      key={panellist.id}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <span className="text-sm font-medium">
                        {nameById.get(panellist.employee_id) ?? "Not visible to you"}
                      </span>
                      <Badge variant="outline">{panellist.role}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Reviews */}
        <Card>
          <CardHeader>
            <CardTitle>Scores under comparison</CardTitle>
            <CardDescription>
              What the ratings produced, and what the panel decided. The two are
              always shown together — an adjustment never replaces the score it
              changed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ordered.length === 0 ? (
              <EmptyState
                title="No reviews in scope"
                description="No review in this cycle matches the department or grade this session compares. Widen the session's scope, or add participants to the cycle."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Calculated</TableHead>
                      <TableHead className="text-right">Adjusted</TableHead>
                      <TableHead className="text-right">Difference</TableHead>
                      <TableHead>Reason for the difference</TableHead>
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ordered.map((review) => {
                      const assignment = assignmentByEmployee.get(review.employee_id);
                      const reviewStatus = reviewStatusStyle(review.status);
                      const adjustment = adjustmentByReview.get(review.id);
                      // The movement shown is the delta the database stored
                      // with the adjustment, not a figure worked out here.
                      const difference = adjustment?.delta ?? null;
                      const name =
                        nameById.get(review.employee_id) ?? "Not visible to you";
                      return (
                        <TableRow key={review.id}>
                          <TableCell>
                            <Link
                              href={`/performance/reviews/${review.id}`}
                              className="font-medium underline-offset-4 hover:underline"
                            >
                              {name}
                            </Link>
                            <span className="block font-mono text-xs text-muted-foreground">
                              {numberById.get(review.employee_id) ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {assignment?.job_title ?? "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={reviewStatus.variant}
                              className={reviewStatus.className}
                            >
                              {reviewStatus.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {formatScore(review.calculated_score)}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {formatScore(review.calibrated_score)}
                          </TableCell>
                          <TableCell
                            className={`text-right whitespace-nowrap tabular-nums ${
                              difference !== null && Number(difference) !== 0
                                ? "font-medium"
                                : ""
                            }`}
                          >
                            {difference === null
                              ? "—"
                              : `${Number(difference) > 0 ? "+" : ""}${formatScore(difference)}`}
                          </TableCell>
                          <TableCell className="max-w-72 text-sm text-muted-foreground">
                            {adjustment?.reason ??
                              (review.calibrated_score !== null
                                ? "Adjusted in another session"
                                : "Not adjusted")}
                          </TableCell>
                          <TableCell className="text-right">
                            {canCalibrate ? (
                              <AdjustScoreDialog
                                sessionId={session.id}
                                reviewId={review.id}
                                employeeName={name}
                                calculatedScore={review.calculated_score}
                                calibratedScore={review.calibrated_score}
                                disabled={
                                  !open ||
                                  review.status === "finalised" ||
                                  review.calculated_score === null
                                }
                              />
                            ) : (
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/performance/reviews/${review.id}`}>
                                  Open
                                </Link>
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Reviews with no calculated score cannot be adjusted — there is
              nothing to adjust from. A finalised review cannot be calibrated at
              all.
            </p>
          </CardContent>
        </Card>

        {/* History */}
        <Card>
          <CardHeader>
            <CardTitle>Adjustments made in this session</CardTitle>
            <CardDescription>
              An append-only record. Nothing here can be edited or removed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {adjustmentRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                This panel has not adjusted any score.
              </p>
            ) : (
              <ol className="grid gap-3">
                {adjustmentRows.map((adjustment) => {
                  const review = reviewRows.find(
                    (row) => row.id === adjustment.review_id,
                  );
                  return (
                    <li key={adjustment.id} className="flex gap-3">
                      <div
                        className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground"
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-medium">
                            {review
                              ? (nameById.get(review.employee_id) ?? "An employee")
                              : "An employee"}
                          </span>{" "}
                          <span className="tabular-nums">
                            {formatScore(adjustment.previous_score)} →{" "}
                            {formatScore(adjustment.adjusted_score)}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(adjustment.adjusted_at)}
                        </p>
                        <p className="mt-1 text-sm">{adjustment.reason}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
