import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Paperclip } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  formatDate,
  formatDateTime,
  isTaskOverdue,
  ownerRoleLabel,
  planStatusStyle,
  plural,
  relativeDays,
  SETTLED_TASK_STATUSES,
  taskStatusStyle,
} from "../format";
import {
  CompleteTaskDialog,
  ReassignTaskDialog,
  WaiveTaskDialog,
  type DocumentOption,
  type OwnerOption,
} from "./task-actions";

export const metadata: Metadata = { title: "Onboarding plan" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function OnboardingPlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.ONBOARDING_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: plan } = await supabase
    .from("onboarding_plans")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides plans outside the caller's scope; treat them as missing.
  if (!plan) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.ONBOARDING_MANAGE);

  const [
    { data: employee },
    { data: tasks },
    { data: template },
    { data: templateTasks },
    { data: documents },
    { data: colleagues },
    { data: probations },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number, work_email")
      .eq("id", plan.employee_id)
      .maybeSingle(),
    supabase
      .from("onboarding_tasks")
      .select("*")
      .eq("plan_id", plan.id)
      .order("task_order"),
    plan.template_id
      ? supabase
          .from("onboarding_templates")
          .select("id, code, name")
          .eq("id", plan.template_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // The evidence guidance lives on the template task, not the copy.
    plan.template_id
      ? supabase
          .from("onboarding_template_tasks")
          .select("id, evidence_note")
          .eq("template_id", plan.template_id)
      : Promise.resolve({ data: [] }),
    // Evidence can only be a document already filed against this employee.
    supabase
      .from("documents")
      .select("id, title, expiry_date, created_at")
      .eq("employee_id", plan.employee_id)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("company_id", plan.company_id)
      .eq("record_status", "active")
      .order("surname")
      .limit(1000),
    supabase
      .from("probation_periods")
      .select("id, status, start_date, end_date")
      .eq("employee_id", plan.employee_id)
      .order("start_date", { ascending: false })
      .limit(5),
  ]);

  const taskRows = tasks ?? [];
  const colleagueRows = colleagues ?? [];
  const probationRows = probations ?? [];

  const taskById = new Map(taskRows.map((task) => [task.id, task]));
  const ownerById = new Map(
    colleagueRows.map((colleague) => [colleague.id, colleague]),
  );
  const evidenceNoteByTemplateTask = new Map(
    (templateTasks ?? []).map((templateTask) => [
      templateTask.id,
      templateTask.evidence_note,
    ]),
  );
  const documentOptions: DocumentOption[] = (documents ?? []).map((document) => ({
    id: document.id,
    label: `${document.title} · filed ${formatDate(document.created_at)}`,
  }));
  const ownerOptions: OwnerOption[] = colleagueRows.map((colleague) => ({
    id: colleague.id,
    label: `${employeeDisplayName(colleague)}${
      colleague.employee_number ? ` (${colleague.employee_number})` : ""
    }`,
  }));

  const settled = taskRows.filter((task) => SETTLED_TASK_STATUSES.has(task.status));
  const overdue = taskRows.filter(isTaskOverdue);
  const percent =
    taskRows.length === 0
      ? 0
      : Math.round((settled.length / taskRows.length) * 100);
  const status = planStatusStyle(plan.status);
  const employeeName = employee ? employeeDisplayName(employee) : "Unknown employee";
  const openProbation = probationRows.find((probation) =>
    ["active", "extended"].includes(probation.status),
  );

  return (
    <div>
      <PageHeader
        title={employeeName}
        description={`Onboarding from ${formatDate(plan.start_date)}${
          plan.target_completion_date
            ? `, targeted for completion by ${formatDate(plan.target_completion_date)}`
            : ""
        }.`}
      >
        <Button asChild variant="ghost">
          <Link href="/onboarding">← All onboarding</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge {...status} />
        <Badge variant="outline">
          {settled.length}/{taskRows.length} tasks done ({percent}%)
        </Badge>
        {overdue.length > 0 ? (
          <Badge variant="destructive">{plural(overdue.length, "overdue task")}</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {template ? `${template.code} — ${template.name}` : "No template recorded"}
          {employee?.employee_number ? ` · ${employee.employee_number}` : ""}
        </span>
        {openProbation ? (
          <Button asChild variant="outline" size="xs">
            <Link href={`/onboarding/probation/${openProbation.id}`}>
              Probation to {formatDate(openProbation.end_date)}
            </Link>
          </Button>
        ) : null}
      </div>

      {overdue.length > 0 ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(overdue.length, "task")} passed their due date and are still
            outstanding.
          </span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Tasks</CardTitle>
          <CardDescription>
            In the order the template sets. A task that waits on another cannot
            be completed until its predecessor is completed or waived, and a
            task marked as needing evidence cannot be completed without an
            attached document — both rules are enforced by the database.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {taskRows.length === 0 ? (
            <EmptyState
              title="No tasks on this plan"
              description="The template this plan was built from had no tasks."
            />
          ) : (
            <ul className="divide-y rounded-lg border">
              {taskRows.map((task) => {
                const style = taskStatusStyle(task.status);
                const isOverdue = isTaskOverdue(task);
                const isSettled = SETTLED_TASK_STATUSES.has(task.status);
                const predecessor = task.depends_on_task_id
                  ? taskById.get(task.depends_on_task_id)
                  : undefined;
                // "Waiting on" is worked out from the predecessor's real
                // status, not from this task's stored one, so the list stays
                // honest even if a status was set elsewhere.
                const waitingOn =
                  predecessor && !SETTLED_TASK_STATUSES.has(predecessor.status)
                    ? predecessor.title
                    : null;
                const owner = task.owner_employee_id
                  ? ownerById.get(task.owner_employee_id)
                  : undefined;

                return (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-3 py-3"
                  >
                    <div className="min-w-0 grow">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono text-xs text-muted-foreground">
                          {task.code ?? String(task.task_order)}
                        </span>
                        <span className="font-medium">{task.title}</span>
                        {/* An overdue task shows as overdue rather than as
                            whatever it was last set to — that is the thing the
                            reader has to act on, and the shared mapping gives
                            it a warning triangle instead of the tone's clock. */}
                        {isOverdue && !isSettled ? (
                          <StatusBadge status="overdue" />
                        ) : (
                          <StatusBadge {...style} />
                        )}
                        {task.requires_evidence ? (
                          <Badge variant="outline">
                            <Paperclip className="size-3" aria-hidden />
                            Evidence required
                          </Badge>
                        ) : null}
                        {!task.is_mandatory ? (
                          <Badge variant="outline">Optional</Badge>
                        ) : null}
                      </p>

                      {task.description ? (
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {task.description}
                        </p>
                      ) : null}

                      <p className="mt-1 text-xs text-muted-foreground">
                        {ownerRoleLabel(task.owner_role)}
                        {owner ? ` · ${employeeDisplayName(owner)}` : ""}
                        {task.due_date
                          ? ` · due ${formatDate(task.due_date)} (${relativeDays(
                              task.due_date,
                            )})`
                          : " · no due date"}
                      </p>

                      {waitingOn ? (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                          Waiting on “{waitingOn}”.
                        </p>
                      ) : predecessor ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Followed “{predecessor.title}”, which is settled.
                        </p>
                      ) : null}

                      {task.status === "completed" ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Completed {formatDateTime(task.completed_at)}
                          {task.evidence_document_id
                            ? " · evidence attached"
                            : ""}
                          {task.notes ? ` — ${task.notes}` : ""}
                        </p>
                      ) : null}
                      {task.status === "waived" ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Waived
                          {task.waiver_reason ? ` — ${task.waiver_reason}` : ""}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1">
                      {isSettled ? null : (
                        <>
                          <CompleteTaskDialog
                            taskId={task.id}
                            title={task.title}
                            requiresEvidence={task.requires_evidence}
                            evidenceNote={
                              task.template_task_id
                                ? evidenceNoteByTemplateTask.get(
                                    task.template_task_id,
                                  ) ?? null
                                : null
                            }
                            documents={documentOptions}
                            waitingOn={waitingOn}
                          />
                          <WaiveTaskDialog
                            taskId={task.id}
                            title={task.title}
                            isMandatory={task.is_mandatory}
                          />
                          {canManage ? (
                            <ReassignTaskDialog
                              taskId={task.id}
                              title={task.title}
                              currentRole={task.owner_role}
                              currentOwnerId={task.owner_employee_id}
                              employees={ownerOptions}
                            />
                          ) : null}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
