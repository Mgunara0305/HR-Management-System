import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getGrievancesSupabase } from "@/domains/grievances/database";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import {
  actionStatusStyle,
  categoryLabel,
  formatDate,
  formatDateTime,
  isLiveStatus,
  plural,
  stageStyle,
  statusStyle,
  todayIso,
} from "@/domains/grievances/format";
import {
  AcknowledgeGrievanceDialog,
  AddActionDialog,
  AssignHandlerDialog,
  CompleteActionDialog,
  EscalateDialog,
  RecordMeetingDialog,
  RecordOutcomeDialog,
  type EmployeeOption,
} from "./grievance-actions";

export const metadata: Metadata = { title: "Grievance" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function GrievanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission(PERMISSIONS.GRIEVANCES_HANDLE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getGrievancesSupabase();
  const { data: grievance } = await supabase
    .from("grievances")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides grievances outside the caller's scope; treat them as missing.
  if (!grievance) notFound();

  const [{ data: meetings }, { data: actions }, { data: department }] =
    await Promise.all([
      supabase
        .from("grievance_meetings")
        .select("*")
        .eq("grievance_id", grievance.id)
        .order("meeting_number"),
      supabase
        .from("grievance_actions")
        .select("*")
        .eq("grievance_id", grievance.id)
        .order("created_at"),
      grievance.about_department_id
        ? supabase
            .from("departments")
            .select("id, name")
            .eq("id", grievance.about_department_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const meetingRows = meetings ?? [];
  const actionRows = actions ?? [];

  const referencedIds = [
    ...new Set(
      [
        grievance.raised_by_employee_id,
        grievance.handler_employee_id,
        grievance.about_employee_id,
        ...meetingRows.map((meeting) => meeting.chair_employee_id),
        ...actionRows.map((action) => action.owner_employee_id),
      ].filter((value): value is string => value !== null && value !== undefined),
    ),
  ];

  const [{ data: referenced }, { data: candidates }] = await Promise.all([
    referencedIds.length > 0
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .in("id", referencedIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("company_id", grievance.company_id)
      .eq("record_status", "active")
      .order("surname")
      .limit(500),
  ]);

  const nameById = new Map(
    (referenced ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const employeeOptions: EmployeeOption[] = (candidates ?? []).map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee),
    employeeNumber: employee.employee_number,
  }));

  const stage = stageStyle(grievance.stage);
  const status = statusStyle(grievance.status);
  const live = isLiveStatus(grievance.status);
  const openActions = actionRows.filter(
    (action) => action.status !== "completed" && action.status !== "cancelled",
  );
  const overdue =
    live &&
    grievance.target_resolution_date !== null &&
    grievance.target_resolution_date < todayIso();
  const raiserName = nameById.get(grievance.raised_by_employee_id) ?? "Not visible to you";

  return (
    <div>
      <PageHeader
        title={grievance.reference ?? "Grievance"}
        description={`Raised by ${raiserName} on ${formatDate(grievance.raised_on)} · ${categoryLabel(
          grievance.category,
        )}`}
      >
        <Button asChild variant="ghost">
          <Link href="/relations/grievances">← All grievances</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge
          status={grievance.stage}
          label={stage.label}
          tone={stage.tone}
        />
        <StatusBadge
          status={grievance.status}
          label={status.label}
          tone={status.tone}
        />
        {grievance.is_confidential ? (
          <Badge variant="outline">Confidential</Badge>
        ) : null}
        {overdue ? <Badge variant="destructive">Past target date</Badge> : null}
        <span className="text-sm text-muted-foreground">
          {plural(meetingRows.length, "meeting")} · {plural(openActions.length, "open action")}
        </span>
      </div>

      <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        This grievance is visible to {raiserName}, its handler and holders of the
        grievance permissions. The person it is about has no access to it, and
        nothing on this page is shown to them.
      </p>

      <div className="mb-6 flex flex-wrap gap-2">
        {grievance.status === "open" ? (
          <AcknowledgeGrievanceDialog
            grievanceId={grievance.id}
            currentTargetDate={grievance.target_resolution_date}
          />
        ) : null}
        <AssignHandlerDialog
          grievanceId={grievance.id}
          employees={employeeOptions}
          currentHandlerId={grievance.handler_employee_id}
          currentTargetDate={grievance.target_resolution_date}
        />
        <RecordOutcomeDialog
          grievanceId={grievance.id}
          hasOutcome={grievance.outcome !== null}
        />
        {grievance.stage !== "appeal" ? (
          <EscalateDialog
            grievanceId={grievance.id}
            currentTargetDate={grievance.target_resolution_date}
          />
        ) : null}
      </div>

      <div className="grid gap-6">
        {/* The complaint */}
        <Card>
          <CardHeader>
            <CardTitle>The grievance</CardTitle>
            <CardDescription>
              In the employee&apos;s own words, with what they have asked for.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Summary</p>
                <p className="mt-0.5 text-sm">{grievance.summary}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">Detail</p>
                <p className="mt-0.5 text-sm whitespace-pre-line">
                  {grievance.detail ?? "Nothing further was written."}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">
                  What the employee has asked for
                </p>
                <p className="mt-0.5 text-sm whitespace-pre-line">
                  {grievance.desired_outcome ?? "Not stated."}
                </p>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Handler</dt>
                  <dd className="mt-0.5 text-sm">
                    {grievance.handler_employee_id
                      ? (nameById.get(grievance.handler_employee_id) ??
                        "Not visible to you")
                      : "Not assigned"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Acknowledged</dt>
                  <dd className="mt-0.5 text-sm">
                    {formatDateTime(grievance.acknowledged_at)}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Target date</dt>
                  <dd className="mt-0.5 text-sm">
                    {formatDate(grievance.target_resolution_date)}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Concerns</dt>
                  <dd className="mt-0.5 text-sm">
                    {grievance.about_employee_id
                      ? (nameById.get(grievance.about_employee_id) ??
                        "A person not visible to you")
                      : (department?.name ?? "Not attributed to a person or team")}
                  </dd>
                </div>
              </dl>
            </div>
          </CardContent>
        </Card>

        {/* Meetings */}
        <Card>
          <CardHeader>
            <CardTitle>Meetings</CardTitle>
            <CardDescription>
              The record that the employee was heard, and that they were offered
              someone to accompany them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <RecordMeetingDialog
                  grievanceId={grievance.id}
                  employees={employeeOptions}
                  nextMeetingNumber={meetingRows.length + 1}
                />
              </div>

              {meetingRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No meeting has been recorded yet.
                </p>
              ) : (
                <ol className="grid gap-3">
                  {meetingRows.map((meeting) => (
                    <li key={meeting.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          Meeting {meeting.meeting_number} ·{" "}
                          {formatDateTime(meeting.held_at)}
                          {meeting.location ? ` · ${meeting.location}` : ""}
                        </p>
                        {meeting.employee_attended === null ? (
                          <Badge variant="outline">Attendance not recorded</Badge>
                        ) : meeting.employee_attended ? (
                          <Badge
                            variant="default"
                            className="bg-emerald-600 text-white dark:bg-emerald-700"
                          >
                            Employee attended
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Employee did not attend</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {meeting.chair_employee_id
                          ? `Chaired by ${
                              nameById.get(meeting.chair_employee_id) ??
                              "someone not visible to you"
                            } · `
                          : ""}
                        {meeting.companion_offered
                          ? "Companion offered"
                          : "Companion not offered"}
                        {meeting.companion_name
                          ? ` · accompanied by ${meeting.companion_name}`
                          : ""}
                      </p>
                      {meeting.notes ? (
                        <p className="mt-2 text-sm whitespace-pre-line">
                          {meeting.notes}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Actions */}
        <Card>
          <CardHeader>
            <CardTitle>Actions</CardTitle>
            <CardDescription>
              What has actually been agreed to happen, and whether it has.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <AddActionDialog
                  grievanceId={grievance.id}
                  employees={employeeOptions}
                />
              </div>

              {actionRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No action has been recorded. A grievance closed with no action
                  and no reasoning is one the employee will not accept.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {actionRows.map((action) => {
                    const actionStatus = actionStatusStyle(action.status);
                    const actionOverdue =
                      action.status !== "completed" &&
                      action.status !== "cancelled" &&
                      action.due_date !== null &&
                      action.due_date < todayIso();
                    return (
                      <li key={action.id} className="px-3 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm">{action.action}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {action.owner_employee_id
                                ? `${
                                    nameById.get(action.owner_employee_id) ??
                                    "Owner not visible to you"
                                  } · `
                                : "No owner · "}
                              {action.due_date
                                ? `due ${formatDate(action.due_date)}`
                                : "no due date"}
                              {action.completed_on
                                ? ` · completed ${formatDate(action.completed_on)}`
                                : ""}
                            </p>
                            {action.note ? (
                              <p className="mt-1 text-sm whitespace-pre-line">
                                {action.note}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {actionOverdue ? (
                              <Badge variant="destructive">Overdue</Badge>
                            ) : null}
                            <StatusBadge
                              status={action.status}
                              label={actionStatus.label}
                              tone={actionStatus.tone}
                            />
                            {action.status !== "completed" &&
                            action.status !== "cancelled" ? (
                              <CompleteActionDialog
                                actionId={action.id}
                                action={action.action}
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

        {/* Outcome */}
        <Card>
          <CardHeader>
            <CardTitle>Outcome</CardTitle>
            <CardDescription>
              The decision and the reasoning the employee is given.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {grievance.outcome === null ? (
              <p className="text-sm text-muted-foreground">
                No outcome has been recorded yet.
              </p>
            ) : (
              <div className="grid gap-3">
                {grievance.status === "escalated" ? (
                  <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
                    This decision has been appealed. It stands on the record as
                    the decision the appeal is against.
                  </p>
                ) : null}
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Decision</p>
                  <p className="mt-0.5 text-sm">{grievance.outcome}</p>
                </div>
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Reasoning</p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {grievance.outcome_reason ?? "Not recorded."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>Recorded {formatDateTime(grievance.resolved_at)}</span>
                  {grievance.employee_satisfied === null ? (
                    <Badge variant="outline">Employee response not yet known</Badge>
                  ) : grievance.employee_satisfied ? (
                    <Badge
                      variant="default"
                      className="bg-emerald-600 text-white dark:bg-emerald-700"
                    >
                      Employee satisfied
                    </Badge>
                  ) : (
                    <Badge variant="destructive">Employee not satisfied</Badge>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
