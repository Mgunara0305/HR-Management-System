"use client";

import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, Gavel, Plus, UserCheck } from "lucide-react";
import { toast } from "sonner";

import {
  acknowledgeGrievanceAction,
  addGrievanceActionAction,
  assignGrievanceHandlerAction,
  completeGrievanceActionAction,
  escalateGrievanceAction,
  recordGrievanceMeetingAction,
  recordGrievanceOutcomeAction,
} from "@/domains/grievances/actions";
import { OUTCOME_OPTIONS, REASON_MIN, todayIso } from "@/domains/grievances/format";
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

export interface EmployeeOption {
  id: string;
  name: string;
  employeeNumber: string | null;
}

/** Shared wrapper: run a form action, toast on success, close the dialog. */
function useDialogForm(
  action: (
    prev: ActionResult | undefined,
    formData: FormData,
  ) => Promise<ActionResult>,
  successMessage: string,
  close: () => void,
) {
  return useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await action(prev, formData);
      if (result.ok) {
        toast.success(successMessage);
        close();
      }
      return result;
    },
    undefined,
  );
}

function fieldErrors(state: ActionResult | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function failureMessage(state: ActionResult | undefined) {
  return state && !state.ok ? state.message : undefined;
}

/**
 * Acknowledge receipt and, optionally, commit to a date by which the employee
 * will have an answer.
 */
export function AcknowledgeGrievanceDialog({
  grievanceId,
  currentTargetDate,
}: {
  grievanceId: string;
  currentTargetDate: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [targetDate, setTargetDate] = useState(currentTargetDate ?? "");
  const [pending, startTransition] = useTransition();

  const acknowledge = () => {
    startTransition(async () => {
      const result = await acknowledgeGrievanceAction(grievanceId, targetDate);
      if (result.ok) {
        toast.success("Grievance acknowledged.");
        setOpen(false);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CheckCircle2 className="size-4" aria-hidden />
          Acknowledge
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Acknowledge this grievance</DialogTitle>
          <DialogDescription>
            This records that the grievance has been received. The employee sees
            the acknowledgement and the target date on their own concerns page.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="ack-target">Target date for an answer (optional)</Label>
          <Input
            id="ack-target"
            type="date"
            value={targetDate}
            min={todayIso()}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={acknowledge}>
            {pending ? "Saving…" : "Acknowledge"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Assign the handler. The database refuses a handler who is the subject of the
 * grievance or the person who raised it; if that happens the refusal is shown
 * exactly as the database worded it.
 */
export function AssignHandlerDialog({
  grievanceId,
  employees,
  currentHandlerId,
  currentTargetDate,
}: {
  grievanceId: string;
  employees: EmployeeOption[];
  currentHandlerId: string | null;
  currentTargetDate: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    assignGrievanceHandlerAction,
    "Handler assigned.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <UserCheck className="size-4" aria-hidden />
          {currentHandlerId ? "Change handler" : "Assign handler"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assign a handler</DialogTitle>
          <DialogDescription>
            The handler runs the grievance and can see it whatever their other
            permissions. The database will not accept the person who raised the
            grievance, or the person it is about.
          </DialogDescription>
        </DialogHeader>
        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No employee record is visible to you here, so a handler cannot be
            chosen.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failureMessage(state)} />
            <input type="hidden" name="grievance_id" value={grievanceId} />
            <div className="grid gap-2">
              <Label htmlFor="handler">Handler</Label>
              <select
                id="handler"
                name="handler_employee_id"
                required
                defaultValue={currentHandlerId ?? ""}
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose an employee…
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                    {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "handler_employee_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="handler-target">Target date (optional)</Label>
              <Input
                id="handler-target"
                name="target_resolution_date"
                type="date"
                defaultValue={currentTargetDate ?? ""}
              />
              <FieldErrors errors={fieldErrors(state, "target_resolution_date")} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Assign handler"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Record a grievance meeting, including whether a companion was offered. */
export function RecordMeetingDialog({
  grievanceId,
  employees,
  nextMeetingNumber,
}: {
  grievanceId: string;
  employees: EmployeeOption[];
  nextMeetingNumber: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    recordGrievanceMeetingAction,
    "Meeting recorded.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Record meeting
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record meeting {nextMeetingNumber}</DialogTitle>
          <DialogDescription>
            What was discussed, who chaired it, and whether the employee was
            offered someone to accompany them.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="grievance_id" value={grievanceId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="meeting-held">Date and time</Label>
              <Input
                id="meeting-held"
                name="held_at"
                type="datetime-local"
                required
              />
              <FieldErrors errors={fieldErrors(state, "held_at")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="meeting-location">Location (optional)</Label>
              <Input
                id="meeting-location"
                name="location"
                maxLength={200}
                placeholder="Meeting room, branch office, by video"
              />
              <FieldErrors errors={fieldErrors(state, "location")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="meeting-chair">Chaired by (optional)</Label>
              <select
                id="meeting-chair"
                name="chair_employee_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "chair_employee_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="meeting-attended">Employee attended</Label>
              <select
                id="meeting-attended"
                name="employee_attended"
                defaultValue="yes"
                className={SELECT_CLASS}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
                <option value="unknown">Not recorded</option>
              </select>
              <FieldErrors errors={fieldErrors(state, "employee_attended")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 pt-6">
              <input
                id="meeting-companion"
                name="companion_offered"
                type="checkbox"
                defaultChecked
                className="size-4 rounded border-input"
              />
              <Label htmlFor="meeting-companion" className="font-normal">
                A companion was offered
              </Label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="meeting-companion-name">
                Companion present (optional)
              </Label>
              <Input
                id="meeting-companion-name"
                name="companion_name"
                maxLength={150}
              />
              <FieldErrors errors={fieldErrors(state, "companion_name")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="meeting-notes">Notes</Label>
            <Textarea
              id="meeting-notes"
              name="notes"
              rows={5}
              maxLength={8000}
              placeholder="What was said, what was agreed, what happens next"
            />
            <FieldErrors errors={fieldErrors(state, "notes")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record meeting"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add an action with an owner and a due date. */
export function AddActionDialog({
  grievanceId,
  employees,
}: {
  grievanceId: string;
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    addGrievanceActionAction,
    "Action added.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add action
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an action</DialogTitle>
          <DialogDescription>
            Something specific that will be done, with an owner and a date. This
            is the part of a grievance the employee can actually see change.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="grievance_id" value={grievanceId} />
          <div className="grid gap-2">
            <Label htmlFor="action-text">Action</Label>
            <Textarea
              id="action-text"
              name="action"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              placeholder="Review the Saturday roster against till coverage"
            />
            <FieldErrors errors={fieldErrors(state, "action")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="action-owner">Owner (optional)</Label>
              <select
                id="action-owner"
                name="owner_employee_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not assigned</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "owner_employee_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="action-due">Due date (optional)</Label>
              <Input id="action-due" name="due_date" type="date" />
              <FieldErrors errors={fieldErrors(state, "due_date")} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add action"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Mark an action complete, with an optional note on what was done. */
export function CompleteActionDialog({
  actionId,
  action,
}: {
  actionId: string;
  action: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const complete = () => {
    startTransition(async () => {
      const result = await completeGrievanceActionAction(actionId, note);
      if (result.ok) {
        toast.success("Action completed.");
        setOpen(false);
        setNote("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Complete
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Complete this action</DialogTitle>
          <DialogDescription>{action}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`complete-note-${actionId}`}>
            What was done (optional)
          </Label>
          <Textarea
            id={`complete-note-${actionId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={2000}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={complete}>
            {pending ? "Saving…" : "Mark complete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Record the outcome, the reasoning, and whether the employee accepted it. */
export function RecordOutcomeDialog({
  grievanceId,
  hasOutcome,
}: {
  grievanceId: string;
  hasOutcome: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<string>("resolved");
  const [state, formAction, pending] = useDialogForm(
    recordGrievanceOutcomeAction,
    "Outcome recorded.",
    () => setOpen(false),
  );

  const selected = OUTCOME_OPTIONS.find((option) => option.value === decision);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Gavel className="size-4" aria-hidden />
          {hasOutcome ? "Revise outcome" : "Record outcome"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record the outcome</DialogTitle>
          <DialogDescription>
            This closes the current stage. The reasoning recorded here is what
            the employee is told, so write it as they will read it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="grievance_id" value={grievanceId} />

          <div className="grid gap-2">
            <Label htmlFor="outcome-decision">Decision</Label>
            <select
              id="outcome-decision"
              name="decision"
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
              className={SELECT_CLASS}
            >
              {OUTCOME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {selected ? (
              <p className="text-xs text-muted-foreground">{selected.description}</p>
            ) : null}
            <FieldErrors errors={fieldErrors(state, "decision")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="outcome-summary">Outcome</Label>
            <Input
              id="outcome-summary"
              name="outcome"
              required
              minLength={5}
              maxLength={300}
              placeholder="A second cashier will be rostered for the Saturday peak"
            />
            <FieldErrors errors={fieldErrors(state, "outcome")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="outcome-reason">
              Reasoning{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="outcome-reason"
              name="outcome_reason"
              rows={5}
              required
              minLength={REASON_MIN}
              maxLength={8000}
              placeholder="What was found, and why the decision follows from it"
            />
            <FieldErrors errors={fieldErrors(state, "outcome_reason")} />
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="outcome-satisfied">Employee satisfied</Label>
            <select
              id="outcome-satisfied"
              name="employee_satisfied"
              defaultValue="unknown"
              className={SELECT_CLASS}
            >
              <option value="unknown">Not yet known</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
            <FieldErrors errors={fieldErrors(state, "employee_satisfied")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record outcome"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Move the grievance to the appeal stage, with the grounds recorded. */
export function EscalateDialog({
  grievanceId,
  currentTargetDate,
}: {
  grievanceId: string;
  currentTargetDate: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    escalateGrievanceAction,
    "Moved to the appeal stage.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Escalate to appeal</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Move to the appeal stage</DialogTitle>
          <DialogDescription>
            Use this when the employee does not accept the outcome. The decision
            already recorded stays on the file as the one being appealed, and the
            grounds below are added as an open action so the appeal is actually
            heard.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="grievance_id" value={grievanceId} />
          <div className="grid gap-2">
            <Label htmlFor="escalate-reason">
              Grounds for the appeal{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="escalate-reason"
              name="reason"
              rows={4}
              required
              minLength={REASON_MIN}
              maxLength={2000}
              placeholder="What the employee says was wrong with the decision"
            />
            <FieldErrors errors={fieldErrors(state, "reason")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="escalate-target">
              New target date for the appeal (optional)
            </Label>
            <Input
              id="escalate-target"
              name="target_resolution_date"
              type="date"
              defaultValue={currentTargetDate ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "target_resolution_date")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Move to appeal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
