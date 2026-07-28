"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  confirmEnrolmentAction,
  recordAttendanceAction,
  recordEffectivenessAction,
  recordResultAction,
  withdrawEnrolmentAction,
} from "@/domains/training/actions";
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
import { RESULT_OPTIONS } from "./format";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const today = () => new Date().toISOString().slice(0, 10);

/** Add whole months to a date-only string, clamping to the month's last day. */
function addMonths(date: string, months: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  const day = parsed.getUTCDate();
  parsed.setUTCDate(1);
  parsed.setUTCMonth(parsed.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, 0),
  ).getUTCDate();
  parsed.setUTCDate(Math.min(day, lastDay));
  return parsed.toISOString().slice(0, 10);
}

export interface EnrolmentSummary {
  id: string;
  employeeName: string;
  status: string;
  result: string | null;
  score: number | string | null;
  completedOn: string | null;
  certificateNumber: string | null;
  certificateExpiresOn: string | null;
  effectivenessRating: number | string | null;
  effectivenessNote: string | null;
  effectivenessAssessedOn: string | null;
  /** Course certificate validity, used to suggest an expiry date. */
  certificateValidMonths: number | null;
}

/** Confirm a nominated or waitlisted place. Capacity is re-checked by the database. */
export function ConfirmEnrolmentButton({
  enrolmentId,
  employeeName,
}: {
  enrolmentId: string;
  employeeName: string;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await confirmEnrolmentAction(enrolmentId);
          if (result.ok) {
            toast.success(`${employeeName} confirmed.`);
          } else {
            // The capacity guard raises here too: a waitlisted place cannot be
            // confirmed once the session has filled up in the meantime.
            toast.error(result.message);
          }
        })
      }
    >
      {pending ? "Confirming…" : "Confirm"}
    </Button>
  );
}

export function WithdrawEnrolmentDialog({
  enrolmentId,
  employeeName,
}: {
  enrolmentId: string;
  employeeName: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs">
          Withdraw
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Withdraw {employeeName} from this session?</DialogTitle>
          <DialogDescription>
            The place is released, so anyone on the waitlist can be confirmed
            into it. The reason is kept on the enrolment and in the audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`withdraw-${enrolmentId}`}>
            Reason <span className="text-muted-foreground">(required)</span>
          </Label>
          <Textarea
            id={`withdraw-${enrolmentId}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Why the place is being given up…"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              const trimmed = reason.trim();
              if (trimmed.length < 5) {
                toast.error("Say why the place is being given up.");
                return;
              }
              startTransition(async () => {
                const result = await withdrawEnrolmentAction(enrolmentId, trimmed);
                if (result.ok) {
                  toast.success("Place withdrawn.");
                  setOpen(false);
                  setReason("");
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Withdrawing…" : "Withdraw place"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ATTENDANCE_OPTIONS = [
  { value: "attended", label: "Attended in full" },
  { value: "partially_attended", label: "Partly attended" },
  { value: "absent", label: "Did not attend" },
] as const;

export function RecordAttendanceDialog({
  enrolment,
}: {
  enrolment: EnrolmentSummary;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] =
    useState<(typeof ATTENDANCE_OPTIONS)[number]["value"]>("attended");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Attendance
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Attendance — {enrolment.employeeName}</DialogTitle>
          <DialogDescription>
            Record what actually happened. A partial attendance or an absence
            needs a note, because it may affect whether the course counts.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`attendance-status-${enrolment.id}`}>Attendance</Label>
            <select
              id={`attendance-status-${enrolment.id}`}
              className={selectClass}
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as (typeof ATTENDANCE_OPTIONS)[number]["value"])
              }
            >
              {ATTENDANCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`attendance-note-${enrolment.id}`}>
              Note{" "}
              <span className="text-muted-foreground">
                {status === "attended" ? "(optional)" : "(required)"}
              </span>
            </Label>
            <Textarea
              id={`attendance-note-${enrolment.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="What happened, and when you were told…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              const trimmed = note.trim();
              if (status !== "attended" && trimmed.length < 5) {
                toast.error("A partial attendance or an absence needs a note.");
                return;
              }
              startTransition(async () => {
                const result = await recordAttendanceAction(
                  enrolment.id,
                  status,
                  trimmed === "" ? undefined : trimmed,
                );
                if (result.ok) {
                  toast.success("Attendance recorded.");
                  setOpen(false);
                  setNote("");
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Saving…" : "Record attendance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Record the outcome. A passing result on a course that teaches a skill raises
 * the employee's recorded level by database trigger, which is why this dialog
 * says so rather than offering a second place to type the same number.
 */
export function RecordResultDialog({ enrolment }: { enrolment: EnrolmentSummary }) {
  const [open, setOpen] = useState(false);
  const [completedOn, setCompletedOn] = useState(enrolment.completedOn ?? today());
  const [expiresOn, setExpiresOn] = useState(enrolment.certificateExpiresOn ?? "");
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordResultAction(prev, formData);
    if (result.ok) {
      toast.success("Result recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  /** Suggest an expiry from the course's stated validity, still editable. */
  const onCompletedChange = (value: string) => {
    setCompletedOn(value);
    if (enrolment.certificateValidMonths && value) {
      setExpiresOn(addMonths(value, enrolment.certificateValidMonths));
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          {enrolment.result ? "Edit result" : "Result"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Result — {enrolment.employeeName}</DialogTitle>
          <DialogDescription>
            A pass, merit, or distinction on a course that teaches a skill raises
            that employee&apos;s recorded level automatically. The skills matrix
            picks it up as soon as this is saved.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="enrolment_id" value={enrolment.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`result-${enrolment.id}`}>Result</Label>
              <select
                id={`result-${enrolment.id}`}
                name="result"
                className={selectClass}
                defaultValue={enrolment.result ?? "pass"}
              >
                {RESULT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.result} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`score-${enrolment.id}`}>Score</Label>
              <Input
                id={`score-${enrolment.id}`}
                name="score"
                type="number"
                step="0.01"
                min="0"
                max="100"
                defaultValue={enrolment.score === null ? "" : String(enrolment.score)}
                placeholder="Optional"
              />
              <FieldErrors errors={failure?.fieldErrors?.score} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`completed-${enrolment.id}`}>Completed on</Label>
              <Input
                id={`completed-${enrolment.id}`}
                name="completed_on"
                type="date"
                value={completedOn}
                onChange={(event) => onCompletedChange(event.target.value)}
              />
              <FieldErrors errors={failure?.fieldErrors?.completed_on} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`cert-number-${enrolment.id}`}>Certificate number</Label>
              <Input
                id={`cert-number-${enrolment.id}`}
                name="certificate_number"
                maxLength={80}
                defaultValue={enrolment.certificateNumber ?? ""}
                placeholder="Optional"
              />
              <FieldErrors errors={failure?.fieldErrors?.certificate_number} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`cert-expiry-${enrolment.id}`}>Certificate expires on</Label>
              <Input
                id={`cert-expiry-${enrolment.id}`}
                name="certificate_expires_on"
                type="date"
                value={expiresOn}
                onChange={(event) => setExpiresOn(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {enrolment.certificateValidMonths
                  ? `This course states a certificate validity of ${enrolment.certificateValidMonths} months — the date above is suggested from the completion date and can be changed.`
                  : "Leave empty if the certificate does not expire."}
              </p>
              <FieldErrors errors={failure?.fieldErrors?.certificate_expires_on} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save result"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Effectiveness is recorded after the fact against observed work. It is not
 * derived from the result or the score — a pass says the course was completed,
 * not that anything changed on the job.
 */
export function RecordEffectivenessDialog({
  enrolment,
}: {
  enrolment: EnrolmentSummary;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordEffectivenessAction(prev, formData);
    if (result.ok) {
      toast.success("Effectiveness recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs" disabled={!enrolment.result}>
          {enrolment.effectivenessAssessedOn ? "Edit review" : "Effectiveness"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Effectiveness — {enrolment.employeeName}</DialogTitle>
          <DialogDescription>
            Some weeks after the course, record what changed in the work. This is
            a judgement about observed practice, not a restatement of the result.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="enrolment_id" value={enrolment.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`eff-rating-${enrolment.id}`}>Rating</Label>
              <Input
                id={`eff-rating-${enrolment.id}`}
                name="effectiveness_rating"
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                defaultValue={
                  enrolment.effectivenessRating === null
                    ? ""
                    : String(enrolment.effectivenessRating)
                }
              />
              <FieldErrors errors={failure?.fieldErrors?.effectiveness_rating} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`eff-date-${enrolment.id}`}>Assessed on</Label>
              <Input
                id={`eff-date-${enrolment.id}`}
                name="effectiveness_assessed_on"
                type="date"
                required
                defaultValue={enrolment.effectivenessAssessedOn ?? today()}
              />
              <FieldErrors errors={failure?.fieldErrors?.effectiveness_assessed_on} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`eff-note-${enrolment.id}`}>
                What changed in the work{" "}
                <span className="text-muted-foreground">(required)</span>
              </Label>
              <Textarea
                id={`eff-note-${enrolment.id}`}
                name="effectiveness_note"
                rows={4}
                required
                minLength={10}
                maxLength={1000}
                defaultValue={enrolment.effectivenessNote ?? ""}
                placeholder="What the employee now does differently, and how you know…"
              />
              <FieldErrors errors={failure?.fieldErrors?.effectiveness_note} />
            </div>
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
