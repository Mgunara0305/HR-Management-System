"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { CalendarClock, Lock, SearchCheck } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  finaliseAttendanceAction,
  recordClockAction,
  reviewAbsenceAction,
  runAbsenceDetectionAction,
} from "@/domains/attendance/actions";
import { cn } from "@/lib/utils";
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

export interface EmployeeOption {
  id: string;
  name: string;
}

/**
 * Native <select> styled to match the shadcn Input — plain selects keep form
 * submission simple and support an empty option (see branch-forms exemplar).
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:*:bg-popover",
        className,
      )}
      {...props}
    />
  );
}

function useCloseOnSuccess(
  state: ActionResult | undefined,
  setOpen: (open: boolean) => void,
  successMessage: string,
) {
  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      toast.success(successMessage);
    }
  }, [state, setOpen, successMessage]);
}

const CLOCK_KINDS = [
  { value: "in", label: "Clock in" },
  { value: "out", label: "Clock out" },
  { value: "break_start", label: "Break start" },
  { value: "break_end", label: "Break end" },
];

export function ManualClockDialog({ employees }: { employees: EmployeeOption[] }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(recordClockAction, undefined);
  useCloseOnSuccess(state, setOpen, "Clock event recorded.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CalendarClock className="size-4" aria-hidden />
          Manual clock entry
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Manual clock entry</DialogTitle>
          <DialogDescription>
            Record a clock event on an employee&apos;s behalf. The raw event is
            appended and the day is re-derived immediately.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="mc-employee">Employee</Label>
            <NativeSelect id="mc-employee" name="employee_id" required defaultValue="">
              <option value="" disabled>
                Select an employee…
              </option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={field("employee_id")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="mc-kind">Event</Label>
              <NativeSelect id="mc-kind" name="kind" required defaultValue="in">
                {CLOCK_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </NativeSelect>
              <FieldErrors errors={field("kind")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="mc-time">Time</Label>
              <Input id="mc-time" name="event_time" type="datetime-local" required />
              <FieldErrors errors={field("event_time")} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="mc-note">Note</Label>
            <Input
              id="mc-note"
              name="note"
              maxLength={300}
              placeholder="Why is this being recorded manually?"
            />
            <FieldErrors errors={field("note")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Recording…" : "Record event"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DetectAbsencesButton({
  date,
  enabled,
}: {
  date: string;
  enabled: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      disabled={!enabled || pending}
      title={enabled ? undefined : "Absence detection runs on past dates only"}
      onClick={() => {
        startTransition(async () => {
          const result = await runAbsenceDetectionAction(date);
          if (result.ok) {
            toast.success(
              result.data.created === 0
                ? "No new absences detected."
                : `${result.data.created} absence${result.data.created === 1 ? "" : "s"} created.`,
            );
          } else {
            toast.error(result.message);
          }
        });
      }}
    >
      <SearchCheck className="size-4" aria-hidden />
      {pending ? "Detecting…" : "Detect absences"}
    </Button>
  );
}

export function FinaliseDayDialog({
  date,
  enabled,
}: {
  date: string;
  enabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          disabled={!enabled}
          title={enabled ? undefined : "Only past days can be finalised"}
        >
          <Lock className="size-4" aria-hidden />
          Finalise day
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Finalise attendance for {date}?</DialogTitle>
          <DialogDescription>
            Finalised records lock against re-derivation: later clock events or
            roster changes no longer rewrite them, and changes require the
            formal correction flow. Records with a pending correction are
            skipped.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await finaliseAttendanceAction(date);
                if (result.ok) {
                  toast.success(
                    `${result.data.finalised} record${result.data.finalised === 1 ? "" : "s"} finalised.`,
                  );
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Finalising…" : "Finalise day"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const REVIEW_OUTCOMES = [
  { value: "authorised", label: "Authorised" },
  { value: "unauthorised", label: "Unauthorised" },
  { value: "leave_converted", label: "Converted to leave" },
  { value: "attendance_corrected", label: "Attendance corrected" },
  { value: "unresolved", label: "Unresolved" },
  { value: "hr_review", label: "Escalate to HR review" },
];

export interface ReviewableAbsence {
  id: string;
  employeeName: string;
  date: string;
  category: string;
  explanation: string | null;
  managerComment: string | null;
  hrComment: string | null;
  payrollImpact: boolean;
  disciplinaryFlag: boolean;
}

export function ReviewAbsenceDialog({ absence }: { absence: ReviewableAbsence }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(reviewAbsenceAction, undefined);
  useCloseOnSuccess(state, setOpen, "Absence review saved.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Review absence</DialogTitle>
          <DialogDescription>
            {absence.employeeName} · {absence.date} · {absence.category}
          </DialogDescription>
        </DialogHeader>
        {absence.explanation ? (
          <div className="rounded-md bg-muted p-3 text-sm">
            <p className="mb-1 font-medium">Latest explanation</p>
            <p className="text-muted-foreground">{absence.explanation}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No written explanation has been submitted.
          </p>
        )}
        {absence.managerComment ? (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Manager comment:</span>{" "}
            {absence.managerComment}
          </p>
        ) : null}
        {absence.hrComment ? (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">HR comment:</span>{" "}
            {absence.hrComment}
          </p>
        ) : null}
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="absence_id" value={absence.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="rv-outcome">Outcome</Label>
            <NativeSelect id="rv-outcome" name="outcome" required defaultValue="authorised">
              {REVIEW_OUTCOMES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={field("outcome")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rv-comment">Comment</Label>
            <Textarea
              id="rv-comment"
              name="comment"
              maxLength={500}
              rows={3}
              placeholder="Reasoning behind the decision"
            />
            <FieldErrors errors={field("comment")} />
          </div>
          <div className="grid gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="payroll_impact"
                defaultChecked={absence.payrollImpact}
                className="size-4 accent-primary"
              />
              Flag for payroll impact (unpaid absence)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="disciplinary_flag"
                defaultChecked={absence.disciplinaryFlag}
                className="size-4 accent-primary"
              />
              Flag for disciplinary follow-up
            </label>
            <p className="text-xs text-muted-foreground">
              These flags feed payroll (Phase 4) and discipline (Phase 6) —
              nothing happens automatically when they are set.
            </p>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save review"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
