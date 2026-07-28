"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  decideShiftSwapAction,
  requestShiftSwapAction,
} from "@/domains/attendance/actions";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs";

export interface SwapColleague {
  id: string;
  name: string;
}

/** Offer one of my upcoming shifts to a colleague. */
export function RequestSwapDialog({
  assignmentId,
  dateLabel,
  shiftLabel,
  colleagues,
}: {
  assignmentId: string;
  dateLabel: string;
  shiftLabel: string;
  colleagues: SwapColleague[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await requestShiftSwapAction(prev, formData);
    if (result.ok) {
      toast.success("Swap requested — your colleague must accept first.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ArrowLeftRight className="size-4" aria-hidden />
          Request swap
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request a shift swap</DialogTitle>
          <DialogDescription>
            {shiftLabel} on {dateLabel}. Your colleague must accept before a
            manager approves the swap.
          </DialogDescription>
        </DialogHeader>
        {colleagues.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You cannot see any colleagues to swap with. Ask your manager or HR
            to arrange the swap for you.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <FormError message={failure?.message} />
            <div className="grid gap-2">
              <Label htmlFor={`swap-target-${assignmentId}`}>Swap with</Label>
              <select
                id={`swap-target-${assignmentId}`}
                name="target_employee"
                required
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose a colleague
                </option>
                {colleagues.map((colleague) => (
                  <option key={colleague.id} value={colleague.id}>
                    {colleague.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.target_employee} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`swap-reason-${assignmentId}`}>
                Reason{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Textarea
                id={`swap-reason-${assignmentId}`}
                name="reason"
                maxLength={300}
                placeholder="e.g. Family commitment that afternoon"
              />
              <FieldErrors errors={failure?.fieldErrors?.reason} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Requesting…" : "Request swap"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Participant decisions only: the swap partner accepts, the requester
 * cancels. Manager approval / rejection happens in Approvals.
 */
export function SwapActionButton({
  swapId,
  action,
}: {
  swapId: string;
  action: "accept" | "cancel";
}) {
  const [pending, startTransition] = useTransition();
  const isAccept = action === "accept";

  return (
    <Button
      size="sm"
      variant={isAccept ? "default" : "outline"}
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await decideShiftSwapAction(swapId, action);
          if (result.ok) {
            toast.success(
              isAccept
                ? "Swap accepted — it now awaits manager approval."
                : "Swap request cancelled.",
            );
          } else {
            toast.error(result.message);
          }
        });
      }}
    >
      {pending
        ? isAccept
          ? "Accepting…"
          : "Cancelling…"
        : isAccept
          ? "Accept"
          : "Cancel"}
    </Button>
  );
}
