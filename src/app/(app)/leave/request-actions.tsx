"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { requestLeaveCancellationAction } from "@/domains/leave/actions";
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

/**
 * Row actions for "My requests": pending / returned requests cancel
 * immediately; approved leave raises a cancellation request that the
 * approver must decide.
 */
export function LeaveRequestRowActions({
  requestId,
  status,
}: {
  requestId: string;
  status: string;
}) {
  if (status === "pending" || status === "pending_hr" || status === "returned") {
    return <CancelNowDialog requestId={requestId} />;
  }
  if (status === "approved") {
    return <RequestCancellationDialog requestId={requestId} />;
  }
  return null;
}

function CancelNowDialog({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) setReason("");
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Cancel
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this leave request?</DialogTitle>
          <DialogDescription>
            The request has not been approved yet, so it is cancelled
            immediately and any reserved days are released.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`cancel-reason-${requestId}`}>
            Reason{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id={`cancel-reason-${requestId}`}
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Keep request
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await requestLeaveCancellationAction(
                  requestId,
                  reason.trim() || "Cancelled by requester",
                );
                if (result.ok) {
                  toast.success("Leave request cancelled.");
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Cancelling…" : "Cancel request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RequestCancellationDialog({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setReason("");
      setError(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Request cancellation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request cancellation</DialogTitle>
          <DialogDescription>
            This leave is already approved, so cancelling it needs your
            approver&apos;s sign-off. The days are returned once the
            cancellation is approved.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`cancel-req-reason-${requestId}`}>Reason</Label>
          <Textarea
            id={`cancel-req-reason-${requestId}`}
            rows={3}
            maxLength={500}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why do you no longer need this leave?"
          />
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Close
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              if (reason.trim().length < 3) {
                setError("Give a short cancellation reason.");
                return;
              }
              setError(null);
              startTransition(async () => {
                const result = await requestLeaveCancellationAction(
                  requestId,
                  reason.trim(),
                );
                if (result.ok) {
                  toast.success("Cancellation request sent for approval.");
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Sending…" : "Request cancellation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
