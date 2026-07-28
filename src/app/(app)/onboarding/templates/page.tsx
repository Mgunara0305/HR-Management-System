import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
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
import { ownerRoleLabel, plural } from "../format";
import {
  TemplateDialog,
  TemplateTaskDialog,
  type DependencyOption,
} from "./template-forms";

export const metadata: Metadata = { title: "Onboarding templates" };

export default async function OnboardingTemplatesPage() {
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

  // A template with no company is a group-wide default, visible to everyone in
  // scope but editable only by someone who manages onboarding group-wide.
  const { data: templates } = await supabase
    .from("onboarding_templates")
    .select("*")
    .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
    .order("company_id", { nullsFirst: false })
    .order("code");
  const templateRows = templates ?? [];

  const templateIds = templateRows.map((template) => template.id);
  const { data: tasks } = templateIds.length
    ? await supabase
        .from("onboarding_template_tasks")
        .select("*")
        .in("template_id", templateIds)
        .order("task_order")
    : { data: [] };
  const taskRows = tasks ?? [];

  const tasksByTemplate = new Map<string, typeof taskRows>();
  for (const task of taskRows) {
    const existing = tasksByTemplate.get(task.template_id);
    if (existing) existing.push(task);
    else tasksByTemplate.set(task.template_id, [task]);
  }
  const taskById = new Map(taskRows.map((task) => [task.id, task]));

  return (
    <div>
      <PageHeader
        title="Onboarding templates"
        description={`The task lists new starters at ${activeCompany.name} are put through.`}
      >
        <Button asChild variant="ghost">
          <Link href="/onboarding">← All onboarding</Link>
        </Button>
        {canManage ? <TemplateDialog companyId={activeCompany.id} /> : null}
      </PageHeader>

      {templateRows.length === 0 ? (
        <EmptyState
          title="No onboarding templates"
          description={
            canManage
              ? "Create a template, then add the tasks a new starter goes through. Each task's due date is stored as a number of days from the start date."
              : "No onboarding template has been configured for this company yet."
          }
        />
      ) : (
        <div className="grid gap-6">
          {templateRows.map((template) => {
            const templateTasks = tasksByTemplate.get(template.id) ?? [];
            const isGroupDefault = template.company_id === null;
            // Only tasks of the same template may be chosen as a dependency.
            const dependencyOptions: DependencyOption[] = templateTasks.map(
              (task) => ({
                id: task.id,
                label: `${task.code} — ${task.title}`,
              }),
            );
            const nextOrder =
              templateTasks.reduce(
                (highest, task) => Math.max(highest, task.task_order),
                0,
              ) + 10;
            // A group-wide default is edited from wherever it was defined.
            const canEdit = canManage && !isGroupDefault;

            return (
              <Card key={template.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {template.code}
                        </span>
                        {template.name}
                        {template.is_default ? (
                          <Badge variant="secondary">Default</Badge>
                        ) : null}
                        {template.is_archived ? (
                          <Badge variant="outline">Archived</Badge>
                        ) : null}
                        {isGroupDefault ? (
                          <Badge variant="outline">Group default</Badge>
                        ) : null}
                      </CardTitle>
                      <CardDescription>
                        {template.description ?? "No description recorded."}
                        {template.applies_to_employment_type
                          ? ` · Applies to ${template.applies_to_employment_type} hires.`
                          : ""}{" "}
                        {plural(templateTasks.length, "task")}.
                      </CardDescription>
                    </div>
                    {canEdit ? (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <TemplateDialog
                          companyId={template.company_id ?? activeCompany.id}
                          template={{
                            id: template.id,
                            code: template.code,
                            name: template.name,
                            description: template.description,
                            applies_to_employment_type:
                              template.applies_to_employment_type,
                            is_default: template.is_default,
                            is_archived: template.is_archived,
                          }}
                        />
                        <TemplateTaskDialog
                          templateId={template.id}
                          dependencies={dependencyOptions}
                          nextOrder={nextOrder}
                        />
                      </div>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  {canManage && isGroupDefault ? (
                    <p className="mb-3 text-sm text-muted-foreground">
                      This template belongs to the whole group rather than to{" "}
                      {activeCompany.name}, so it is read-only here. Plans can
                      still be built from it.
                    </p>
                  ) : null}
                  {templateTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      This template has no tasks yet, so a plan built from it
                      would be empty.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-16 text-right">
                              Order
                            </TableHead>
                            <TableHead>Task</TableHead>
                            <TableHead>Owner</TableHead>
                            <TableHead className="text-right">Due day</TableHead>
                            <TableHead>Waits on</TableHead>
                            <TableHead>Rules</TableHead>
                            {canEdit ? (
                              <TableHead className="w-20 text-right">
                                Edit
                              </TableHead>
                            ) : null}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {templateTasks.map((task) => {
                            const predecessor = task.depends_on_task_id
                              ? taskById.get(task.depends_on_task_id)
                              : undefined;
                            return (
                              <TableRow key={task.id}>
                                <TableCell className="text-right tabular-nums text-muted-foreground">
                                  {task.task_order}
                                </TableCell>
                                <TableCell>
                                  <span className="font-mono text-xs text-muted-foreground">
                                    {task.code}
                                  </span>{" "}
                                  <span className="font-medium">{task.title}</span>
                                  {task.description ? (
                                    <span className="block text-xs text-muted-foreground">
                                      {task.description}
                                    </span>
                                  ) : null}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  {ownerRoleLabel(task.owner_role)}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap tabular-nums">
                                  +{task.due_offset_days}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  {predecessor ? (
                                    <span className="text-sm">
                                      {predecessor.code}
                                      <span className="block text-xs text-muted-foreground">
                                        {predecessor.title}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <span className="flex flex-wrap gap-1">
                                    {task.is_mandatory ? (
                                      <Badge variant="outline">Mandatory</Badge>
                                    ) : (
                                      <Badge variant="outline">Optional</Badge>
                                    )}
                                    {task.requires_evidence ? (
                                      <Badge variant="secondary">Evidence</Badge>
                                    ) : null}
                                  </span>
                                  {task.evidence_note ? (
                                    <span className="mt-1 block text-xs text-muted-foreground">
                                      {task.evidence_note}
                                    </span>
                                  ) : null}
                                </TableCell>
                                {canEdit ? (
                                  <TableCell className="text-right">
                                    <TemplateTaskDialog
                                      templateId={template.id}
                                      task={{
                                        id: task.id,
                                        code: task.code,
                                        title: task.title,
                                        description: task.description,
                                        task_order: task.task_order,
                                        owner_role: task.owner_role,
                                        due_offset_days: task.due_offset_days,
                                        is_mandatory: task.is_mandatory,
                                        requires_evidence: task.requires_evidence,
                                        evidence_note: task.evidence_note,
                                        depends_on_task_id: task.depends_on_task_id,
                                      }}
                                      dependencies={dependencyOptions}
                                      nextOrder={nextOrder}
                                    />
                                  </TableCell>
                                ) : null}
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
