"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Play, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  activateImprovementPlanAction,
  addImprovementCheckinAction,
  addImprovementObjectiveAction,
  assessImprovementObjectiveAction,
  closeImprovementPlanAction,
} from "@/domains/performance/actions";
import {
  OBJECTIVE_ASSESSMENT_OPTIONS,
  PLAN_CLOSE_ACTIONS,
  PLAN_OUTCOME_MIN,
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

/** Move a draft plan to active — only an active plan can be closed. */
export function ActivatePlanButton({ planId }: { planId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await activateImprovementPlanAction(planId);
          if (result.ok) {
            toast.success("Plan started.");
            router.refresh();
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      <Play className="size-4" aria-hidden />
      {pending ? "Starting…" : "Start plan"}
    </Button>
  );
}

/** Add an objective. Every objective must be assessed before the plan closes. */
export function AddObjectiveDialog({ planId }: { planId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addImprovementObjectiveAction(prev, formData);
    if (result.ok) {
      toast.success("Objective added.");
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
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add objective
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an objective</DialogTitle>
          <DialogDescription>
            State what has to change and how it will be measured. An objective
            nobody can measure cannot be assessed fairly at the end.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="plan_id" value={planId} />

          <div className="grid gap-2">
            <Label htmlFor="objective-title">Title</Label>
            <Input
              id="objective-title"
              name="title"
              required
              minLength={3}
              maxLength={200}
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="objective-description">Description (optional)</Label>
            <Textarea
              id="objective-description"
              name="description"
              rows={2}
              maxLength={2000}
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="objective-measure">How it will be measured</Label>
            <Textarea
              id="objective-measure"
              name="measure"
              rows={2}
              required
              minLength={3}
              maxLength={500}
            />
            <FieldErrors errors={field("measure")} />
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="objective-target">Target date (optional)</Label>
            <Input id="objective-target" name="target_date" type="date" />
            <FieldErrors errors={field("target_date")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add objective"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Assess an objective at the end of the plan. */
export function AssessObjectiveDialog({
  objectiveId,
  title,
  currentStatus,
  currentNote,
}: {
  objectiveId: string;
  title: string;
  currentStatus: string;
  currentNote: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await assessImprovementObjectiveAction(prev, formData);
    if (result.ok) {
      toast.success("Objective assessed.");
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
          {currentStatus === "open" ? "Assess" : "Reassess"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assess this objective</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="objective_id" value={objectiveId} />

          <div className="grid gap-2">
            <Label htmlFor={`assessment-status-${objectiveId}`}>Outcome</Label>
            <select
              id={`assessment-status-${objectiveId}`}
              name="status"
              defaultValue={
                currentStatus === "open" ? "met" : currentStatus
              }
              className={SELECT_CLASS}
            >
              {OBJECTIVE_ASSESSMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={field("status")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`assessment-note-${objectiveId}`}>
              What was observed
            </Label>
            <Textarea
              id={`assessment-note-${objectiveId}`}
              name="assessment_note"
              rows={4}
              required
              minLength={5}
              maxLength={2000}
              defaultValue={currentNote ?? ""}
            />
            <FieldErrors errors={field("assessment_note")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save assessment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record a check-in. The plan cannot be closed without at least one. */
export function AddCheckinDialog({ planId }: { planId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addImprovementCheckinAction(prev, formData);
    if (result.ok) {
      toast.success("Check-in recorded.");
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
        <Button variant="outline" size="sm">
          <CalendarPlus className="size-4" aria-hidden />
          Record check-in
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record a check-in</DialogTitle>
          <DialogDescription>
            A plan cannot be closed as successful or unsuccessful without a
            recorded check-in — the database treats it as evidence that support
            was actually given.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="plan_id" value={planId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="checkin-date">Date</Label>
              <Input
                id="checkin-date"
                name="checkin_date"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("checkin_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="checkin-track">On track?</Label>
              <select
                id="checkin-track"
                name="is_on_track"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Too early to say</option>
                <option value="true">On track</option>
                <option value="false">Not on track</option>
              </select>
              <FieldErrors errors={field("is_on_track")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-summary">What was discussed</Label>
            <Textarea
              id="checkin-summary"
              name="progress_summary"
              rows={4}
              required
              minLength={10}
              maxLength={4000}
            />
            <FieldErrors errors={field("progress_summary")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-employee">
              The employee&rsquo;s comment (optional)
            </Label>
            <Textarea
              id="checkin-employee"
              name="employee_comment"
              rows={3}
              maxLength={4000}
            />
            <FieldErrors errors={field("employee_comment")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-support">Support provided (optional)</Label>
            <Textarea
              id="checkin-support"
              name="support_provided"
              rows={2}
              maxLength={4000}
            />
            <FieldErrors errors={field("support_provided")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record check-in"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Close, extend or cancel the plan.
 *
 * The database refuses to close a plan as successful or unsuccessful while any
 * objective is unassessed, when no check-in has been recorded, or without a
 * written outcome. Those refusals are shown to the user in full.
 */
export function ClosePlanDialog({
  planId,
  currentEnd,
  openObjectives,
  checkinCount,
}: {
  planId: string;
  currentEnd: string;
  openObjectives: number;
  checkinCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<
    "successful" | "unsuccessful" | "extend" | "cancel"
  >("successful");
  const [note, setNote] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [pending, startTransition] = useTransition();

  const chosen = PLAN_CLOSE_ACTIONS.find((option) => option.value === action);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Close plan</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Close this improvement plan</DialogTitle>
          <DialogDescription>
            Closing a plan is a decision about a person&rsquo;s job. The outcome
            is recorded with the plan and cannot be quietly changed afterwards.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {openObjectives > 0 || checkinCount === 0 ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {openObjectives > 0
                ? `${openObjectives} objective(s) have not been assessed. `
                : ""}
              {checkinCount === 0 ? "No check-in has been recorded. " : ""}
              The database will refuse a successful or unsuccessful close until
              both are dealt with.
            </p>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="close-action">Outcome</Label>
            <select
              id="close-action"
              value={action}
              onChange={(event) =>
                setAction(
                  event.target.value as
                    | "successful"
                    | "unsuccessful"
                    | "extend"
                    | "cancel",
                )
              }
              className={SELECT_CLASS}
            >
              {PLAN_CLOSE_ACTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {chosen ? (
              <p className="text-xs text-muted-foreground">{chosen.description}</p>
            ) : null}
          </div>

          {action === "extend" ? (
            <div className="grid gap-2">
              <Label htmlFor="close-new-end">New end date</Label>
              <Input
                id="close-new-end"
                type="date"
                value={newEnd}
                min={currentEnd}
                onChange={(event) => setNewEnd(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Must be later than the current end date, {currentEnd}.
              </p>
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="close-note">
              Written outcome{" "}
              <span className="text-muted-foreground">
                (required, at least {PLAN_OUTCOME_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="close-note"
              rows={4}
              maxLength={4000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What was achieved, what was not, and what happens next"
            />
            <p className="text-xs text-muted-foreground">
              {note.trim().length}/{PLAN_OUTCOME_MIN} characters
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || note.trim().length < PLAN_OUTCOME_MIN}
            onClick={() =>
              startTransition(async () => {
                const result = await closeImprovementPlanAction(
                  planId,
                  action,
                  note.trim(),
                  action === "extend" ? newEnd : undefined,
                );
                if (result.ok) {
                  toast.success(
                    action === "extend"
                      ? "Plan extended."
                      : "Plan closed and the outcome recorded.",
                  );
                  setOpen(false);
                  setNote("");
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Saving…" : chosen?.label ?? "Close plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
