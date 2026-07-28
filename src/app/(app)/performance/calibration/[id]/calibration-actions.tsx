"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Scale, UserPlus } from "lucide-react";
import { toast } from "sonner";

import {
  addCalibrationPanellistAction,
  applyCalibrationAction,
  closeCalibrationSessionAction,
} from "@/domains/performance/actions";
import {
  CALIBRATION_REASON_MIN,
  CALIBRATION_ROLE_OPTIONS,
  formatScore,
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

export interface PanelEmployeeOption {
  id: string;
  name: string;
}

/**
 * Adjust one review's score.
 *
 * The reason is mandatory and the database refuses anything under ten
 * characters — the counter here is a courtesy, not the rule. Both the
 * calculated score and the adjusted one are kept, so what the ratings produced
 * stays visible next to what the panel decided.
 */
export function AdjustScoreDialog({
  sessionId,
  reviewId,
  employeeName,
  calculatedScore,
  calibratedScore,
  disabled,
}: {
  sessionId: string;
  reviewId: string;
  employeeName: string;
  calculatedScore: number | null;
  calibratedScore: number | null;
  disabled: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [score, setScore] = useState(
    String(calibratedScore ?? calculatedScore ?? ""),
  );
  const [reason, setReason] = useState("");

  const submit = () => {
    const value = Number(score);
    if (!Number.isFinite(value)) {
      toast.error("Enter the score the panel agreed.");
      return;
    }
    startTransition(async () => {
      const result = await applyCalibrationAction(
        sessionId,
        reviewId,
        value,
        reason,
      );
      if (result.ok) {
        toast.success(`Score adjusted to ${formatScore(result.data.score)}.`);
        setOpen(false);
        setReason("");
        router.refresh();
      } else {
        // The database's own words — including its refusal of a short reason.
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs" disabled={disabled}>
          <Scale className="size-3" aria-hidden />
          Adjust
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Adjust {employeeName}&rsquo;s score</DialogTitle>
          <DialogDescription>
            The ratings produced {formatScore(calculatedScore)}. That figure is
            never overwritten: the panel&rsquo;s score is recorded beside it,
            with the reason, and both appear on the review.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`calibrated-score-${reviewId}`}>
              Panel score{" "}
              <span className="text-muted-foreground">
                (0–100, the same basis as the calculated score)
              </span>
            </Label>
            <Input
              id={`calibrated-score-${reviewId}`}
              type="number"
              min={0}
              max={100}
              step="0.0001"
              value={score}
              onChange={(event) => setScore(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`calibration-reason-${reviewId}`}>
              Reason{" "}
              <span className="text-muted-foreground">
                (required, at least {CALIBRATION_REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id={`calibration-reason-${reviewId}`}
              rows={4}
              maxLength={2000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="What the panel saw that the ratings did not capture…"
            />
            <p className="text-xs text-muted-foreground">
              {reason.trim().length}/{CALIBRATION_REASON_MIN} characters. This
              reason is shown on the employee&rsquo;s review.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || reason.trim().length < CALIBRATION_REASON_MIN}
            onClick={submit}
          >
            {pending ? "Saving…" : "Apply adjustment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Record who sat on the panel. */
export function AddPanellistDialog({
  sessionId,
  employees,
}: {
  sessionId: string;
  employees: PanelEmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addCalibrationPanellistAction(prev, formData);
    if (result.ok) {
      toast.success("Panellist added.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserPlus className="size-4" aria-hidden />
          Add panellist
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a panellist</DialogTitle>
          <DialogDescription>
            Who was in the room matters as much as what they decided; the panel
            is recorded with the session.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="session_id" value={sessionId} />

          <div className="grid gap-2">
            <Label htmlFor="panellist-employee">Person</Label>
            <select
              id="panellist-employee"
              name="employee_id"
              required
              defaultValue=""
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Choose a person…
              </option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.employee_id} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="panellist-role">Role on the panel</Label>
            <select
              id="panellist-role"
              name="role"
              defaultValue="panellist"
              className={SELECT_CLASS}
            >
              {CALIBRATION_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.role} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add panellist"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Close the session once the panel has finished. */
export function CloseSessionDialog({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Close session</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Close this calibration session?</DialogTitle>
          <DialogDescription>
            A completed session accepts no further adjustments. Adjustments
            already made stay on the reviews, with their reasons.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="session-close-notes">
            Closing notes <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="session-close-notes"
            rows={3}
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="What the panel concluded"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await closeCalibrationSessionAction(sessionId, notes);
                if (result.ok) {
                  toast.success("Calibration session closed.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Closing…" : "Close session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
