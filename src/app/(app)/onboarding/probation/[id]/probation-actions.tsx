"use client";

import { useActionState, useState, useTransition } from "react";
import { CalendarPlus, CheckCircle2, Plus, ThumbsDown } from "lucide-react";
import { toast } from "sonner";

import {
  addProbationObjectiveAction,
  assessProbationObjectiveAction,
  decideProbationAction,
  recordProbationCheckinAction,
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
import {
  OBJECTIVE_OUTCOME_OPTIONS,
  plural,
  selectClass,
  today,
} from "../../format";

/** The database requires this much reasoning behind any probation decision. */
const DECISION_MIN_NOTE = 10;

export interface ConductorOption {
  id: string;
  label: string;
}

/** Add an objective the new starter is to be measured against. */
export function AddObjectiveDialog({ probationId }: { probationId: string }) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addProbationObjectiveAction(prev, formData);
    if (result.ok) {
      toast.success("Objective added.");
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
        <Button variant="outline" size="xs">
          <Plus className="size-3" aria-hidden />
          Add objective
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New probation objective</DialogTitle>
          <DialogDescription>
            Every objective has to be assessed before the probation can be
            confirmed or failed, so keep them few and measurable.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="probation_id" value={probationId} />

          <div className="grid gap-2">
            <Label htmlFor="objective-title">Objective</Label>
            <Input
              id="objective-title"
              name="title"
              required
              minLength={3}
              maxLength={150}
              placeholder="Serve customers unaided on the till"
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="objective-description">Description</Label>
            <Textarea
              id="objective-description"
              name="description"
              rows={2}
              maxLength={500}
              placeholder="What good looks like…"
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="objective-measure">How it will be measured</Label>
            <Input
              id="objective-measure"
              name="measure"
              maxLength={300}
              placeholder="No till shortages over two consecutive weeks"
            />
            <FieldErrors errors={field("measure")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="objective-target">Target date</Label>
              <Input id="objective-target" name="target_date" type="date" />
              <FieldErrors errors={field("target_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="objective-weight">Weight</Label>
              <Input
                id="objective-weight"
                name="weight"
                type="number"
                min={0}
                max={100}
                step="0.5"
                defaultValue={1}
              />
              <FieldErrors errors={field("weight")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="objective-order">Order</Label>
              <Input
                id="objective-order"
                name="sort_order"
                type="number"
                min={1}
                max={9999}
                defaultValue={100}
              />
              <FieldErrors errors={field("sort_order")} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add objective"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Record the outcome of one objective. Leaving objectives at `open` is what
 * stops a confirm or fail decision going through.
 */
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
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(
    currentStatus === "open" ? "met" : currentStatus,
  );
  const [note, setNote] = useState(currentNote ?? "");
  const [pending, startTransition] = useTransition();

  const assess = () => {
    startTransition(async () => {
      const result = await assessProbationObjectiveAction(
        objectiveId,
        status,
        note || null,
      );
      if (result.ok) {
        toast.success("Objective assessed.");
        setOpen(false);
      } else {
        toast.error(result.message);
      }
    });
  };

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
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`assess-status-${objectiveId}`}>Outcome</Label>
            <select
              id={`assess-status-${objectiveId}`}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={selectClass}
            >
              {OBJECTIVE_OUTCOME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`assess-note-${objectiveId}`}>
              Assessment note{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={`assess-note-${objectiveId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="The evidence behind this outcome…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button disabled={pending} onClick={assess}>
            {pending ? "Saving…" : "Save assessment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Record a probation check-in conversation. */
export function RecordCheckinDialog({
  probationId,
  conductors,
}: {
  probationId: string;
  conductors: ConductorOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordProbationCheckinAction(prev, formData);
    if (result.ok) {
      toast.success("Check-in recorded.");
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
        <Button variant="outline" size="xs">
          <Plus className="size-3" aria-hidden />
          Record check-in
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record a check-in</DialogTitle>
          <DialogDescription>
            A written record of what was discussed, what was agreed, and what
            the employee said. This is the evidence behind whatever the
            probation decision turns out to be.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="probation_id" value={probationId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="checkin-date">Date</Label>
              <Input
                id="checkin-date"
                name="checkin_date"
                type="date"
                required
                defaultValue={today()}
              />
              <FieldErrors errors={field("checkin_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="checkin-conductor">Conducted by</Label>
              <select
                id="checkin-conductor"
                name="conducted_by"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not recorded</option>
                {conductors.map((conductor) => (
                  <option key={conductor.id} value={conductor.id}>
                    {conductor.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("conducted_by")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-summary">Summary</Label>
            <Textarea
              id="checkin-summary"
              name="summary"
              rows={3}
              required
              minLength={5}
              maxLength={2000}
              placeholder="What was discussed…"
            />
            <FieldErrors errors={field("summary")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-comment">Employee&apos;s comment</Label>
            <Textarea
              id="checkin-comment"
              name="employee_comment"
              rows={2}
              maxLength={2000}
              placeholder="In their own words…"
            />
            <FieldErrors errors={field("employee_comment")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="checkin-support">Support agreed</Label>
            <Textarea
              id="checkin-support"
              name="support_agreed"
              rows={2}
              maxLength={1000}
              placeholder="Training, coaching or adjustments agreed…"
            />
            <FieldErrors errors={field("support_agreed")} />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox id="checkin-concerns" name="concerns_raised" />
            <Label htmlFor="checkin-concerns" className="font-normal">
              Concerns were raised at this check-in
            </Label>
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

type Decision = "confirm" | "extend" | "terminate";

/**
 * The confirm, extend and fail decisions. The preconditions belong to the
 * database — every objective assessed, at least ten characters of reasoning,
 * and an extension date later than the current end — and whatever it refuses
 * comes back here word for word.
 */
export function ProbationDecisionDialog({
  probationId,
  endDate,
  openObjectives,
}: {
  probationId: string;
  endDate: string;
  openObjectives: number;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [pending, startTransition] = useTransition();

  const close = () => {
    setDecision(null);
    setNote("");
    setNewEnd("");
  };

  const submit = () => {
    if (!decision) return;
    startTransition(async () => {
      const result = await decideProbationAction(
        probationId,
        decision,
        note,
        decision === "extend" ? newEnd : null,
      );
      if (result.ok) {
        toast.success(
          decision === "confirm"
            ? "Probation confirmed — the employee is now active."
            : decision === "extend"
              ? "Probation extended."
              : "Probation recorded as failed. Employment is unchanged.",
        );
        close();
      } else {
        toast.error(result.message);
      }
    });
  };

  const copy: Record<Decision, { title: string; body: string; cta: string }> = {
    confirm: {
      title: "Confirm this employee in post?",
      body: "The probation closes as confirmed and the employee's status moves from probation to active. The reasoning below is stored on the record and in the audit log.",
      cta: "Confirm employment",
    },
    extend: {
      title: "Extend this probation?",
      body: `The current end date is ${endDate}. Extending keeps the original end date on the record, raises the extension count, and leaves the probation open. The new end date must be later than the current one.`,
      cta: "Extend probation",
    },
    terminate: {
      title: "Record this probation as failed?",
      body: "This records the outcome only. It does not end anyone's employment — dismissal is a separate process with its own notice, approvals and paperwork, and nothing here starts it.",
      cta: "Record as failed",
    },
  };

  const active = decision ? copy[decision] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setDecision("confirm")}>
          <CheckCircle2 className="size-4" aria-hidden />
          Confirm
        </Button>
        <Button variant="outline" onClick={() => setDecision("extend")}>
          <CalendarPlus className="size-4" aria-hidden />
          Extend
        </Button>
        <Button variant="destructive" onClick={() => setDecision("terminate")}>
          <ThumbsDown className="size-4" aria-hidden />
          Fail
        </Button>
      </div>

      <Dialog
        open={decision !== null}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{active?.title ?? "Probation decision"}</DialogTitle>
            <DialogDescription>{active?.body}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            {openObjectives > 0 && decision !== "extend" ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {plural(openObjectives, "objective")} still unassessed. The
                database refuses a confirm or fail decision until every one of
                them has an outcome.
              </p>
            ) : null}

            {decision === "extend" ? (
              <div className="grid gap-2">
                <Label htmlFor="decision-new-end">New end date</Label>
                <Input
                  id="decision-new-end"
                  type="date"
                  value={newEnd}
                  min={endDate}
                  onChange={(event) => setNewEnd(event.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-2">
              <Label htmlFor="decision-note">
                Reasoning{" "}
                <span className="text-muted-foreground">
                  (required, at least {DECISION_MIN_NOTE} characters)
                </span>
              </Label>
              <Textarea
                id="decision-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="What the objectives, check-ins and evidence show…"
              />
              <p className="text-xs text-muted-foreground">
                {note.trim().length}/{DECISION_MIN_NOTE} characters
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button
              variant={decision === "terminate" ? "destructive" : "default"}
              disabled={pending}
              onClick={submit}
            >
              {pending ? "Working…" : (active?.cta ?? "Save decision")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
