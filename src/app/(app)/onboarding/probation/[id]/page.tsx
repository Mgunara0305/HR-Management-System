import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Info } from "lucide-react";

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
import { PageHeader } from "@/components/shell/page-header";
import {
  daysUntil,
  formatDate,
  formatDateTime,
  objectiveStatusStyle,
  plural,
  probationStatusStyle,
  PROBATION_SOON_DAYS,
  relativeDays,
} from "../../format";
import {
  AddObjectiveDialog,
  AssessObjectiveDialog,
  ProbationDecisionDialog,
  RecordCheckinDialog,
  type ConductorOption,
} from "./probation-actions";

export const metadata: Metadata = { title: "Probation" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Statuses where a decision is still to be made. */
const OPEN_STATUSES = ["active", "extended"];

export default async function ProbationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.ONBOARDING_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: probation } = await supabase
    .from("probation_periods")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides probation records outside the caller's scope.
  if (!probation) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.ONBOARDING_MANAGE);

  const [
    { data: employee },
    { data: objectives },
    { data: checkins },
    { data: colleagues },
    { data: plans },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number, employment_status")
      .eq("id", probation.employee_id)
      .maybeSingle(),
    supabase
      .from("probation_objectives")
      .select("*")
      .eq("probation_id", probation.id)
      .order("sort_order"),
    supabase
      .from("probation_checkins")
      .select("*")
      .eq("probation_id", probation.id)
      .order("checkin_date", { ascending: false }),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("company_id", probation.company_id)
      .eq("record_status", "active")
      .order("surname")
      .limit(1000),
    supabase
      .from("onboarding_plans")
      .select("id, status")
      .eq("employee_id", probation.employee_id)
      .neq("status", "cancelled")
      .limit(1),
  ]);

  const objectiveRows = objectives ?? [];
  const checkinRows = checkins ?? [];
  const colleagueRows = colleagues ?? [];
  const relatedPlan = (plans ?? [])[0] ?? null;

  const conductorById = new Map(
    colleagueRows.map((colleague) => [colleague.id, colleague]),
  );
  const conductorOptions: ConductorOption[] = colleagueRows.map((colleague) => ({
    id: colleague.id,
    label: `${employeeDisplayName(colleague)}${
      colleague.employee_number ? ` (${colleague.employee_number})` : ""
    }`,
  }));

  const decidedBy = probation.decided_by
    ? await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", probation.decided_by)
        .maybeSingle()
    : { data: null };

  const status = probationStatusStyle(probation.status);
  const isOpen = OPEN_STATUSES.includes(probation.status);
  const openObjectives = objectiveRows.filter(
    (objective) => objective.status === "open",
  ).length;
  const daysLeft = daysUntil(probation.end_date);
  const endingSoon =
    isOpen && daysLeft !== null && daysLeft <= PROBATION_SOON_DAYS;
  const employeeName = employee ? employeeDisplayName(employee) : "Unknown employee";
  const concerns = checkinRows.filter((checkin) => checkin.concerns_raised).length;

  return (
    <div>
      <PageHeader
        title={`${employeeName} — probation`}
        description={`${formatDate(probation.start_date)} to ${formatDate(
          probation.end_date,
        )}${
          probation.original_end_date &&
          probation.original_end_date !== probation.end_date
            ? ` (originally to ${formatDate(probation.original_end_date)})`
            : ""
        }.`}
      >
        <Button asChild variant="ghost">
          <Link href="/onboarding">← All onboarding</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        {probation.extension_count > 0 ? (
          <Badge variant="outline">
            {plural(probation.extension_count, "extension")}
          </Badge>
        ) : null}
        {isOpen ? (
          <Badge variant="outline">Ends {relativeDays(probation.end_date)}</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {employee?.employee_number ? `${employee.employee_number} · ` : ""}
          Employment status: {employee?.employment_status ?? "unknown"}
        </span>
        {relatedPlan ? (
          <Button asChild variant="outline" size="xs">
            <Link href={`/onboarding/${relatedPlan.id}`}>Onboarding plan</Link>
          </Button>
        ) : null}
      </div>

      {endingSoon ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            This probation ends {relativeDays(probation.end_date)} and still
            needs a decision.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Decision */}
        <Card>
          <CardHeader>
            <CardTitle>Decision</CardTitle>
            <CardDescription>
              Confirm the employee in post, extend the period, or record the
              probation as failed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Failing a probation records the outcome only — it does not end
                  the employee&apos;s employment. Ending employment is a
                  separate process with its own notice, approvals and paperwork.
                </span>
              </div>

              {probation.decided_at ? (
                <div className="rounded-md border p-3">
                  <p className="text-sm">
                    <span className="font-medium">
                      {probation.outcome
                        ? probation.outcome === "terminated"
                          ? "Recorded as failed"
                          : probation.outcome === "confirmed"
                            ? "Confirmed in post"
                            : "Extended"
                        : "Decided"}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      by {decidedBy.data?.full_name ?? "an administrator"} on{" "}
                      {formatDateTime(probation.decided_at)}
                    </span>
                  </p>
                  {probation.outcome_note ? (
                    <p className="mt-1 text-sm">{probation.outcome_note}</p>
                  ) : null}
                </div>
              ) : null}

              {isOpen ? (
                canManage ? (
                  <ProbationDecisionDialog
                    probationId={probation.id}
                    endDate={probation.end_date}
                    openObjectives={openObjectives}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    You can see this probation but not decide it. Onboarding
                    administration permission is required.
                  </p>
                )
              ) : (
                <p className="text-sm text-muted-foreground">
                  This probation is closed, so no further decision can be made
                  on it.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Objectives */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Objectives</CardTitle>
                <CardDescription>
                  {objectiveRows.length === 0
                    ? "Nothing has been set yet."
                    : `${plural(objectiveRows.length, "objective")}, ${openObjectives} still to assess.`}{" "}
                  A confirm or fail decision is refused while any objective is
                  unassessed.
                </CardDescription>
              </div>
              {canManage && isOpen ? (
                <AddObjectiveDialog probationId={probation.id} />
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {objectiveRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No objectives have been set for this probation.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {objectiveRows.map((objective) => {
                  const style = objectiveStatusStyle(objective.status);
                  return (
                    <li
                      key={objective.id}
                      className="flex flex-wrap items-start justify-between gap-3 px-3 py-3"
                    >
                      <div className="min-w-0 grow">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-medium">{objective.title}</span>
                          <Badge variant={style.variant} className={style.className}>
                            {style.label}
                          </Badge>
                        </p>
                        {objective.description ? (
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {objective.description}
                          </p>
                        ) : null}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {objective.measure
                            ? `Measured by: ${objective.measure}`
                            : "No measure recorded"}
                          {objective.target_date
                            ? ` · target ${formatDate(objective.target_date)}`
                            : ""}
                          {` · weight ${objective.weight}`}
                        </p>
                        {objective.assessment_note ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Assessment: {objective.assessment_note}
                          </p>
                        ) : null}
                      </div>
                      {canManage && isOpen ? (
                        <div className="shrink-0">
                          <AssessObjectiveDialog
                            objectiveId={objective.id}
                            title={objective.title}
                            currentStatus={objective.status}
                            currentNote={objective.assessment_note}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Check-ins */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Check-ins</CardTitle>
                <CardDescription>
                  {checkinRows.length === 0
                    ? "No conversation has been recorded yet."
                    : `${plural(checkinRows.length, "check-in")} recorded${
                        concerns > 0 ? `, ${concerns} raising concerns` : ""
                      }.`}
                </CardDescription>
              </div>
              {canManage && isOpen ? (
                <RecordCheckinDialog
                  probationId={probation.id}
                  conductors={conductorOptions}
                />
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {checkinRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing recorded. A decision without recorded conversations is
                hard to defend.
              </p>
            ) : (
              <ol className="grid gap-3">
                {checkinRows.map((checkin) => {
                  const conductor = checkin.conducted_by
                    ? conductorById.get(checkin.conducted_by)
                    : undefined;
                  return (
                    <li key={checkin.id} className="flex gap-3">
                      <div
                        className={`mt-1.5 size-2 shrink-0 rounded-full ${
                          checkin.concerns_raised
                            ? "bg-destructive"
                            : "bg-muted-foreground"
                        }`}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-medium">
                            {formatDate(checkin.checkin_date)}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            {conductor
                              ? `with ${employeeDisplayName(conductor)}`
                              : "conductor not recorded"}
                          </span>
                          {checkin.concerns_raised ? (
                            <Badge variant="destructive" className="ml-2">
                              Concerns raised
                            </Badge>
                          ) : null}
                        </p>
                        {checkin.summary ? (
                          <p className="mt-1 text-sm">{checkin.summary}</p>
                        ) : null}
                        {checkin.employee_comment ? (
                          <p className="mt-1 text-sm text-muted-foreground">
                            Employee: {checkin.employee_comment}
                          </p>
                        ) : null}
                        {checkin.support_agreed ? (
                          <p className="mt-1 text-sm text-muted-foreground">
                            Support agreed: {checkin.support_agreed}
                          </p>
                        ) : null}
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
