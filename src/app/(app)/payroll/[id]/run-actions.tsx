"use client";

import { useState, useTransition } from "react";
import { Calculator, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import {
  acknowledgeExceptionAction,
  calculatePayrollRunAction,
  transitionPayrollRunAction,
} from "@/domains/payroll/actions";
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
import { plural } from "../format";

const REOPEN_MIN_REASON = 10;

/**
 * Stage buttons for the run lifecycle. Each button is rendered only when the
 * caller holds the permission the database enforces AND the run is in the
 * status that transition accepts, so the UI never offers an action the SQL
 * will refuse.
 */
export function RunStageActions({
  runId,
  status,
  canProcess,
  canApprove,
  canReopen,
}: {
  runId: string;
  status: string;
  canProcess: boolean;
  canApprove: boolean;
  canReopen: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [lockOpen, setLockOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [paymentReference, setPaymentReference] = useState("");
  const [reopenReason, setReopenReason] = useState("");

  const canCalculate = canProcess && (status === "draft" || status === "calculated");
  const canSubmit = canProcess && status === "calculated";
  const canApproveNow = canApprove && status === "submitted";
  const canLock = canApprove && status === "approved";
  const canPay = canApprove && status === "locked";
  const canReopenNow = canReopen && (status === "locked" || status === "paid");

  const calculate = () => {
    startTransition(async () => {
      const result = await calculatePayrollRunAction(runId);
      if (result.ok) {
        toast.success(
          `${plural(result.data.employees, "employee")}, ${plural(
            result.data.blockers,
            "blocker",
          )}, ${plural(result.data.warnings, "warning")}.`,
        );
      } else {
        toast.error(result.message);
      }
    });
  };

  const transition = (
    action: "submit" | "approve" | "lock" | "pay" | "reopen",
    successMessage: string,
    note?: string,
    onDone?: () => void,
  ) => {
    startTransition(async () => {
      const result = await transitionPayrollRunAction(runId, action, note);
      if (result.ok) {
        toast.success(successMessage);
        onDone?.();
      } else {
        // Surfaced verbatim: the database refuses, for example, an approval by
        // the same person who submitted the run.
        toast.error(result.message);
      }
    });
  };

  if (
    !canCalculate &&
    !canSubmit &&
    !canApproveNow &&
    !canLock &&
    !canPay &&
    !canReopenNow
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canCalculate ? (
        <Button disabled={pending} onClick={calculate}>
          <Calculator className="size-4" aria-hidden />
          {pending
            ? "Working…"
            : status === "draft"
              ? "Calculate"
              : "Recalculate"}
        </Button>
      ) : null}

      {canSubmit ? (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            transition("submit", "Run submitted for approval.")
          }
        >
          {pending ? "Working…" : "Submit for approval"}
        </Button>
      ) : null}

      {canApproveNow ? (
        <Button
          disabled={pending}
          onClick={() => transition("approve", "Run approved.")}
        >
          {pending ? "Working…" : "Approve"}
        </Button>
      ) : null}

      {canLock ? (
        <Dialog open={lockOpen} onOpenChange={setLockOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Lock className="size-4" aria-hidden />
              Lock
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Lock this payroll run?</DialogTitle>
              <DialogDescription>
                Locking freezes every result: snapshots, earnings, deductions
                and employer contributions become immutable, approved overtime
                and loan instalments are consumed so they cannot be paid twice,
                and payslips, bank files and the journal become available.
                Changing anything afterwards requires a reopen, which creates a
                new version.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setLockOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  transition("lock", "Run locked — results are now immutable.", undefined, () =>
                    setLockOpen(false),
                  )
                }
              >
                {pending ? "Locking…" : "Lock run"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {canPay ? (
        <Dialog open={payOpen} onOpenChange={setPayOpen}>
          <DialogTrigger asChild>
            <Button>Mark paid</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Mark run as paid</DialogTitle>
              <DialogDescription>
                Record the payment reference from the bank once the batch has
                been settled. This is stored against the run and its approval
                history.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="pay-reference">Payment reference</Label>
              <Input
                id="pay-reference"
                value={paymentReference}
                onChange={(event) => setPaymentReference(event.target.value)}
                maxLength={120}
                placeholder="e.g. EFT-2026-07-25-001"
              />
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setPayOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() => {
                  const reference = paymentReference.trim();
                  if (reference.length < 3) {
                    toast.error(
                      "Enter the bank payment reference (at least 3 characters).",
                    );
                    return;
                  }
                  transition("pay", "Run marked as paid.", reference, () => {
                    setPayOpen(false);
                    setPaymentReference("");
                  });
                }}
              >
                {pending ? "Working…" : "Mark paid"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {canReopenNow ? (
        <Dialog open={reopenOpen} onOpenChange={setReopenOpen}>
          <DialogTrigger asChild>
            <Button variant="destructive">
              <RotateCcw className="size-4" aria-hidden />
              Reopen
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Reopen this locked payroll?</DialogTitle>
              <DialogDescription>
                The current version is archived with its control totals, the run
                returns to draft as a new version, and consumed sources
                (approved overtime and loan instalments) are released so a
                recalculation picks them up again. Payslips already published
                stay visible to employees until the run is locked and published
                afresh. The reason below is written to the approval history and
                the audit log.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="reopen-reason">
                Reason{" "}
                <span className="text-muted-foreground">
                  (required, at least {REOPEN_MIN_REASON} characters)
                </span>
              </Label>
              <Textarea
                id="reopen-reason"
                value={reopenReason}
                onChange={(event) => setReopenReason(event.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Why this locked payroll has to be reopened…"
              />
              <p className="text-xs text-muted-foreground">
                {reopenReason.trim().length}/{REOPEN_MIN_REASON} characters
              </p>
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setReopenOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  const reason = reopenReason.trim();
                  if (reason.length < REOPEN_MIN_REASON) {
                    toast.error(
                      `Give a reason of at least ${REOPEN_MIN_REASON} characters.`,
                    );
                    return;
                  }
                  transition(
                    "reopen",
                    "Run reopened as a new draft version.",
                    reason,
                    () => {
                      setReopenOpen(false);
                      setReopenReason("");
                    },
                  );
                }}
              >
                {pending ? "Reopening…" : "Reopen run"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/**
 * Acknowledge an open exception with a mandatory note. Blockers must be
 * acknowledged (or resolved by recalculation) before the run can be submitted.
 */
export function AcknowledgeExceptionDialog({
  exceptionId,
  code,
  employeeName,
  message,
  severityLabel,
}: {
  exceptionId: string;
  code: string;
  employeeName: string;
  message: string;
  severityLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const acknowledge = () => {
    const trimmed = note.trim();
    if (trimmed.length < 5) {
      toast.error("Explain why this exception is acceptable.");
      return;
    }
    startTransition(async () => {
      const result = await acknowledgeExceptionAction(exceptionId, trimmed);
      if (result.ok) {
        toast.success("Exception acknowledged.");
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
          Acknowledge
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Acknowledge exception</DialogTitle>
          <DialogDescription>
            {severityLabel} · {code} · {employeeName}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <p className="text-sm">{message}</p>
          <div className="grid gap-2">
            <Label htmlFor={`ack-note-${exceptionId}`}>
              Note <span className="text-muted-foreground">(required)</span>
            </Label>
            <Textarea
              id={`ack-note-${exceptionId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Why this is acceptable for this run…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={pending} onClick={acknowledge}>
            {pending ? "Saving…" : "Acknowledge"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
