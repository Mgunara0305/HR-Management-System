"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  saveOnboardingTemplateAction,
  saveTemplateTaskAction,
} from "@/domains/onboarding/actions";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import { OWNER_ROLE_OPTIONS, selectClass } from "../format";

export interface TemplateValues {
  id: string;
  code: string;
  name: string;
  description: string | null;
  applies_to_employment_type: string | null;
  is_default: boolean;
  is_archived: boolean;
}

export interface TaskValues {
  id: string;
  code: string;
  title: string;
  description: string | null;
  task_order: number;
  owner_role: string;
  due_offset_days: number;
  is_mandatory: boolean;
  requires_evidence: boolean;
  evidence_note: string | null;
  depends_on_task_id: string | null;
}

/** A task of the same template that this one may be made to wait on. */
export interface DependencyOption {
  id: string;
  label: string;
}

/** Create a template, or edit the one passed in. */
export function TemplateDialog({
  companyId,
  template,
}: {
  companyId: string;
  template?: TemplateValues;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ templateId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveOnboardingTemplateAction(prev, formData);
    if (result.ok) {
      toast.success(template ? "Template updated." : "Template created.");
      setOpen(false);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {template ? (
          <Button variant="outline" size="xs">
            <Pencil className="size-3" aria-hidden />
            Edit template
          </Button>
        ) : (
          <Button>
            <Plus className="size-4" aria-hidden />
            New template
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {template ? "Edit onboarding template" : "New onboarding template"}
          </DialogTitle>
          <DialogDescription>
            A template holds the tasks every new starter of this kind goes
            through. Due dates are stored as offsets in days, so one template
            works for any start date.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />
          {template ? (
            <input type="hidden" name="id" value={template.id} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <div className="grid gap-2">
              <Label htmlFor="template-code">Code</Label>
              <Input
                id="template-code"
                name="code"
                required
                maxLength={20}
                defaultValue={template?.code}
                placeholder="STD-RETAIL"
              />
              <FieldErrors errors={field("code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="template-name">Name</Label>
              <Input
                id="template-name"
                name="name"
                required
                maxLength={150}
                defaultValue={template?.name}
                placeholder="Standard retail onboarding"
              />
              <FieldErrors errors={field("name")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="template-description">Description</Label>
            <Textarea
              id="template-description"
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={template?.description ?? ""}
              placeholder="Who this template applies to…"
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="template-employment-type">
              Applies to employment type{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="template-employment-type"
              name="applies_to_employment_type"
              maxLength={40}
              defaultValue={template?.applies_to_employment_type ?? ""}
              placeholder="permanent"
            />
            <FieldErrors errors={field("applies_to_employment_type")} />
          </div>

          <div className="grid gap-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id="template-default"
                name="is_default"
                defaultChecked={template?.is_default ?? false}
              />
              <Label htmlFor="template-default" className="font-normal">
                Offer this template first for new plans
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="template-archived"
                name="is_archived"
                defaultChecked={template?.is_archived ?? false}
              />
              <Label htmlFor="template-archived" className="font-normal">
                Archived — hidden when creating a plan
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : template ? "Save template" : "Create template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Create or edit one task of a template. The dependency list holds the other
 * tasks of the same template — the database refuses anything else, along with
 * self-references and loops, and its message is shown unchanged.
 */
export function TemplateTaskDialog({
  templateId,
  task,
  dependencies,
  nextOrder,
}: {
  templateId: string;
  task?: TaskValues;
  dependencies: DependencyOption[];
  nextOrder: number;
}) {
  const [open, setOpen] = useState(false);
  const [requiresEvidence, setRequiresEvidence] = useState(
    task?.requires_evidence ?? false,
  );

  const [state, formAction, pending] = useActionState<
    ActionResult<{ taskId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveTemplateTaskAction(prev, formData);
    if (result.ok) {
      toast.success(task ? "Task updated." : "Task added to the template.");
      setOpen(false);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  // A task never appears in its own dependency list.
  const options = dependencies.filter((option) => option.id !== task?.id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {task ? (
          <Button variant="ghost" size="xs">
            <Pencil className="size-3" aria-hidden />
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="xs">
            <Plus className="size-3" aria-hidden />
            Add task
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{task ? "Edit task" : "New template task"}</DialogTitle>
          <DialogDescription>
            The due offset is counted in days from the new starter&apos;s start
            date. A task that requires evidence cannot be completed on a plan
            until a document is attached to it.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="template_id" value={templateId} />
          {task ? <input type="hidden" name="id" value={task.id} /> : null}

          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <div className="grid gap-2">
              <Label htmlFor={`task-code-${task?.id ?? "new"}`}>Code</Label>
              <Input
                id={`task-code-${task?.id ?? "new"}`}
                name="code"
                required
                maxLength={20}
                defaultValue={task?.code}
                placeholder="CONTRACT"
              />
              <FieldErrors errors={field("code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`task-title-${task?.id ?? "new"}`}>Title</Label>
              <Input
                id={`task-title-${task?.id ?? "new"}`}
                name="title"
                required
                minLength={3}
                maxLength={150}
                defaultValue={task?.title}
                placeholder="Signed contract returned"
              />
              <FieldErrors errors={field("title")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`task-description-${task?.id ?? "new"}`}>
              Description
            </Label>
            <Textarea
              id={`task-description-${task?.id ?? "new"}`}
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={task?.description ?? ""}
              placeholder="What has to happen, in plain words…"
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`task-order-${task?.id ?? "new"}`}>Order</Label>
              <Input
                id={`task-order-${task?.id ?? "new"}`}
                name="task_order"
                type="number"
                min={1}
                max={9999}
                required
                defaultValue={task?.task_order ?? nextOrder}
              />
              <FieldErrors errors={field("task_order")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`task-role-${task?.id ?? "new"}`}>Owner role</Label>
              <select
                id={`task-role-${task?.id ?? "new"}`}
                name="owner_role"
                defaultValue={task?.owner_role ?? "hr"}
                className={selectClass}
              >
                {OWNER_ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("owner_role")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`task-offset-${task?.id ?? "new"}`}>
                Due (days from start)
              </Label>
              <Input
                id={`task-offset-${task?.id ?? "new"}`}
                name="due_offset_days"
                type="number"
                min={0}
                max={365}
                required
                defaultValue={task?.due_offset_days ?? 0}
              />
              <FieldErrors errors={field("due_offset_days")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`task-depends-${task?.id ?? "new"}`}>
              Waits on{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <select
              id={`task-depends-${task?.id ?? "new"}`}
              name="depends_on_task_id"
              defaultValue={task?.depends_on_task_id ?? ""}
              className={selectClass}
            >
              <option value="">Nothing — this task can start immediately</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              On a plan, a task that waits on another starts blocked and cannot
              be completed until its predecessor is completed or waived.
            </p>
            <FieldErrors errors={field("depends_on_task_id")} />
          </div>

          <div className="grid gap-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id={`task-mandatory-${task?.id ?? "new"}`}
                name="is_mandatory"
                defaultChecked={task?.is_mandatory ?? true}
              />
              <Label
                htmlFor={`task-mandatory-${task?.id ?? "new"}`}
                className="font-normal"
              >
                Mandatory
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`task-evidence-${task?.id ?? "new"}`}
                name="requires_evidence"
                checked={requiresEvidence}
                onCheckedChange={(checked) => setRequiresEvidence(checked === true)}
              />
              <Label
                htmlFor={`task-evidence-${task?.id ?? "new"}`}
                className="font-normal"
              >
                Requires an evidence document
              </Label>
            </div>
          </div>

          {requiresEvidence ? (
            <div className="grid gap-2">
              <Label htmlFor={`task-evidence-note-${task?.id ?? "new"}`}>
                What counts as evidence
              </Label>
              <Input
                id={`task-evidence-note-${task?.id ?? "new"}`}
                name="evidence_note"
                maxLength={300}
                defaultValue={task?.evidence_note ?? ""}
                placeholder="A scan of the signed contract"
              />
              <FieldErrors errors={field("evidence_note")} />
            </div>
          ) : null}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : task ? "Save task" : "Add task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
