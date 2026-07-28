"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FilePlus2, Plus, TrendingUp } from "lucide-react";
import { toast } from "sonner";

import {
  addPerformanceEvidenceAction,
  agreeGoalAction,
  createGoalAction,
  recordGoalProgressAction,
  updateGoalAction,
} from "@/domains/performance/actions";
import {
  EVIDENCE_TYPE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  GOAL_TYPE_OPTIONS,
  todayIso,
} from "@/domains/performance/format";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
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

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface GoalFormValues {
  id: string;
  title: string;
  description: string | null;
  measure: string | null;
  targetValue: number | string | null;
  actualValue: number | string | null;
  unit: string | null;
  weight: number | string;
  dueDate: string | null;
  status: string;
}

export interface ComponentOption {
  id: string;
  label: string;
}

/**
 * Set a goal for this cycle. The weight is what decides how much of the goal
 * half of the score this goal carries, relative to the employee's other goals
 * — the database works that share out, not this form.
 */
export function NewGoalDialog({
  cycleId,
  employeeId,
  triggerLabel = "Add goal",
}: {
  cycleId: string;
  employeeId: string;
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createGoalAction(prev, formData);
    if (result.ok) {
      toast.success("Goal added as a draft — agree it to make it count.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a goal</DialogTitle>
          <DialogDescription>
            A new goal starts as a draft. Draft goals are ignored when a review
            is finalised — agree the goal once the employee has seen it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="cycle_id" value={cycleId} />
          <input type="hidden" name="employee_id" value={employeeId} />

          <div className="grid gap-2">
            <Label htmlFor="goal-title">Title</Label>
            <Input
              id="goal-title"
              name="title"
              required
              minLength={3}
              maxLength={200}
              placeholder="Till accuracy"
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="goal-description">Description (optional)</Label>
            <Textarea
              id="goal-description"
              name="description"
              rows={2}
              maxLength={2000}
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="goal-type">Type</Label>
              <select
                id="goal-type"
                name="goal_type"
                defaultValue="objective"
                className={SELECT_CLASS}
              >
                {GOAL_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("goal_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="goal-weight">Weight</Label>
              <Input
                id="goal-weight"
                name="weight"
                type="number"
                min={0}
                max={1000}
                step="0.5"
                defaultValue={1}
                required
              />
              <p className="text-xs text-muted-foreground">
                Relative to this employee&rsquo;s other goals.
              </p>
              <FieldErrors errors={field("weight")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="goal-measure">How it will be measured (optional)</Label>
            <Input
              id="goal-measure"
              name="measure"
              maxLength={300}
              placeholder="Variance incidents per quarter"
            />
            <FieldErrors errors={field("measure")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="goal-target">Target (optional)</Label>
              <Input id="goal-target" name="target_value" type="number" step="any" />
              <FieldErrors errors={field("target_value")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="goal-unit">Unit (optional)</Label>
              <Input id="goal-unit" name="unit" maxLength={30} placeholder="incidents" />
              <FieldErrors errors={field("unit")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="goal-category">Category (optional)</Label>
              <Input id="goal-category" name="category" maxLength={60} />
              <FieldErrors errors={field("category")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="goal-start">Start date (optional)</Label>
              <Input id="goal-start" name="start_date" type="date" />
              <FieldErrors errors={field("start_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="goal-due">Due date (optional)</Label>
              <Input id="goal-due" name="due_date" type="date" />
              <FieldErrors errors={field("due_date")} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit a goal's wording, weight, outcome or status. */
export function EditGoalDialog({ goal }: { goal: GoalFormValues }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await updateGoalAction(prev, formData);
    if (result.ok) {
      toast.success("Goal updated.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit goal</DialogTitle>
          <DialogDescription>
            Changing the weight changes how much of the goal half of the score
            this goal carries. Recalculate the review afterwards so the score
            matches its explanation.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="goal_id" value={goal.id} />

          <div className="grid gap-2">
            <Label htmlFor={`edit-title-${goal.id}`}>Title</Label>
            <Input
              id={`edit-title-${goal.id}`}
              name="title"
              required
              minLength={3}
              maxLength={200}
              defaultValue={goal.title}
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`edit-description-${goal.id}`}>Description</Label>
            <Textarea
              id={`edit-description-${goal.id}`}
              name="description"
              rows={2}
              maxLength={2000}
              defaultValue={goal.description ?? ""}
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`edit-measure-${goal.id}`}>Measure</Label>
            <Input
              id={`edit-measure-${goal.id}`}
              name="measure"
              maxLength={300}
              defaultValue={goal.measure ?? ""}
            />
            <FieldErrors errors={field("measure")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`edit-target-${goal.id}`}>Target</Label>
              <Input
                id={`edit-target-${goal.id}`}
                name="target_value"
                type="number"
                step="any"
                defaultValue={goal.targetValue ?? ""}
              />
              <FieldErrors errors={field("target_value")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`edit-actual-${goal.id}`}>Actual</Label>
              <Input
                id={`edit-actual-${goal.id}`}
                name="actual_value"
                type="number"
                step="any"
                defaultValue={goal.actualValue ?? ""}
              />
              <FieldErrors errors={field("actual_value")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`edit-unit-${goal.id}`}>Unit</Label>
              <Input
                id={`edit-unit-${goal.id}`}
                name="unit"
                maxLength={30}
                defaultValue={goal.unit ?? ""}
              />
              <FieldErrors errors={field("unit")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`edit-weight-${goal.id}`}>Weight</Label>
              <Input
                id={`edit-weight-${goal.id}`}
                name="weight"
                type="number"
                min={0}
                max={1000}
                step="0.5"
                required
                defaultValue={String(goal.weight)}
              />
              <FieldErrors errors={field("weight")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`edit-due-${goal.id}`}>Due date</Label>
              <Input
                id={`edit-due-${goal.id}`}
                name="due_date"
                type="date"
                defaultValue={goal.dueDate ?? ""}
              />
              <FieldErrors errors={field("due_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`edit-status-${goal.id}`}>Status</Label>
              <select
                id={`edit-status-${goal.id}`}
                name="status"
                defaultValue={goal.status}
                className={SELECT_CLASS}
              >
                {GOAL_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("status")} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Agree a draft goal — the point at which it starts counting. */
export function AgreeGoalButton({ goalId }: { goalId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await agreeGoalAction(goalId);
          if (result.ok) {
            toast.success("Goal agreed.");
            router.refresh();
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      <CheckCircle2 className="size-3" aria-hidden />
      {pending ? "Working…" : "Agree"}
    </Button>
  );
}

/** Record progress against a goal. The history is append-only. */
export function RecordProgressDialog({
  goalId,
  goalTitle,
  currentProgress,
}: {
  goalId: string;
  goalTitle: string;
  currentProgress: number | string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordGoalProgressAction(prev, formData);
    if (result.ok) {
      toast.success("Progress recorded.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <TrendingUp className="size-3" aria-hidden />
          Progress
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record progress</DialogTitle>
          <DialogDescription>
            {goalTitle} — progress updates cannot be edited or deleted once
            recorded, so the history of a goal stands as evidence in itself.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="goal_id" value={goalId} />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`progress-date-${goalId}`}>Date</Label>
              <Input
                id={`progress-date-${goalId}`}
                name="update_date"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("update_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`progress-percent-${goalId}`}>Progress (%)</Label>
              <Input
                id={`progress-percent-${goalId}`}
                name="progress_percent"
                type="number"
                min={0}
                max={100}
                step="1"
                defaultValue={currentProgress === null ? "" : String(currentProgress)}
              />
              <FieldErrors errors={field("progress_percent")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`progress-actual-${goalId}`}>Actual value</Label>
              <Input
                id={`progress-actual-${goalId}`}
                name="actual_value"
                type="number"
                step="any"
              />
              <FieldErrors errors={field("actual_value")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`progress-note-${goalId}`}>What changed</Label>
            <Textarea
              id={`progress-note-${goalId}`}
              name="note"
              rows={3}
              required
              minLength={3}
              maxLength={2000}
            />
            <FieldErrors errors={field("note")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record progress"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Record evidence. What is recorded here is counted against the goal or
 * competency it is attached to, and that count is what the database checks
 * before a top rating can be finalised.
 */
export function AddEvidenceDialog({
  cycleId,
  employeeId,
  goals,
  competencies,
  triggerLabel = "Add evidence",
}: {
  cycleId: string;
  employeeId: string;
  goals: ComponentOption[];
  competencies: ComponentOption[];
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [attachTo, setAttachTo] = useState("");

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addPerformanceEvidenceAction(prev, formData);
    if (result.ok) {
      toast.success("Evidence recorded.");
      setOpen(false);
      setAttachTo("");
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  const [kind, id] = attachTo.split(":");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <FilePlus2 className="size-4" aria-hidden />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record evidence</DialogTitle>
          <DialogDescription>
            Attach the evidence to the goal or competency it supports. Evidence
            attached to nothing still counts as a record of the year, but it
            does not count towards the minimum a top rating requires.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="cycle_id" value={cycleId} />
          <input type="hidden" name="employee_id" value={employeeId} />
          <input
            type="hidden"
            name="goal_id"
            value={kind === "goal" ? (id ?? "") : ""}
          />
          <input
            type="hidden"
            name="competency_id"
            value={kind === "competency" ? (id ?? "") : ""}
          />

          <div className="grid gap-2">
            <Label htmlFor="evidence-attach">Supports</Label>
            <select
              id="evidence-attach"
              value={attachTo}
              onChange={(event) => setAttachTo(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Not attached to a goal or competency</option>
              {goals.length > 0 ? (
                <optgroup label="Goals">
                  {goals.map((goal) => (
                    <option key={goal.id} value={`goal:${goal.id}`}>
                      {goal.label}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {competencies.length > 0 ? (
                <optgroup label="Competencies">
                  {competencies.map((competency) => (
                    <option
                      key={competency.id}
                      value={`competency:${competency.id}`}
                    >
                      {competency.label}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="evidence-type">Kind of evidence</Label>
              <select
                id="evidence-type"
                name="evidence_type"
                defaultValue="note"
                className={SELECT_CLASS}
              >
                {EVIDENCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("evidence_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="evidence-date">Date</Label>
              <Input
                id="evidence-date"
                name="evidence_date"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("evidence_date")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="evidence-title">Title</Label>
            <Input
              id="evidence-title"
              name="title"
              required
              minLength={3}
              maxLength={200}
              placeholder="Q1–Q3 till variance report"
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="evidence-detail">Detail (optional)</Label>
            <Textarea
              id="evidence-detail"
              name="detail"
              rows={3}
              maxLength={2000}
            />
            <FieldErrors errors={field("detail")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="evidence-source">Source (optional)</Label>
            <Input
              id="evidence-source"
              name="source"
              maxLength={200}
              placeholder="Where this came from"
            />
            <FieldErrors errors={field("source")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record evidence"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
