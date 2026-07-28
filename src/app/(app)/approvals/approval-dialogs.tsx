"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  decideLeaveRequestAction,
  decideLeaveCancellationAction,
} from "@/domains/leave/actions";
import {
  decideAttendanceCorrectionAction,
  decideOvertimeAction,
  decideShiftSwapAction,
} from "@/domains/attendance/actions";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** A single labelled fact inside a review dialog. */
function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <p className="text-sm">{value}</p>
    </div>
  );
}

function NoteField({
  id,
  note,
  onChange,
}: {
  id: string;
  note: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        Decision note{" "}
        <span className="text-muted-foreground">(required to reject)</span>
      </Label>
      <Textarea
        id={id}
        value={note}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Add a short note for the requester…"
        maxLength={500}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

export interface LeaveRequestView {
  id: string;
  status: string;
  employeeName: string;
  typeName: string;
  rangeLabel: string;
  amountLabel: string;
  halvesLabel: string | null;
  reason: string | null;
  submittedLabel: string;
}

export function LeaveReviewDialog({ request }: { request: LeaveRequestView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject" | "return") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a request.");
      return;
    }
    startTransition(async () => {
      const result = await decideLeaveRequestAction(
        request.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          result.data.status === "pending_hr"
            ? "Approved — now awaiting HR verification."
            : action === "approve"
              ? "Leave request approved."
              : action === "reject"
                ? "Leave request rejected."
                : "Leave request returned for correction.",
        );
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
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Leave request</DialogTitle>
          <DialogDescription>
            {request.employeeName} · submitted {request.submittedLabel}
            {request.status === "pending_hr" ? " · HR verification stage" : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Fact label="Leave type" value={request.typeName} />
            <Fact label="Period" value={request.rangeLabel} />
            <Fact label="Chargeable" value={request.amountLabel} />
            <Fact label="Half days" value={request.halvesLabel} />
          </div>
          <Fact label="Reason" value={request.reason} />
          <NoteField
            id={`leave-note-${request.id}`}
            note={note}
            onChange={setNote}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => decide("return")}
          >
            {pending ? "Working…" : "Return"}
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Leave cancellations
// ---------------------------------------------------------------------------

export interface CancellationView {
  id: string;
  employeeName: string;
  typeName: string;
  rangeLabel: string;
  amountLabel: string;
  cancelReason: string;
  requestedLabel: string;
}

export function CancellationReviewDialog({
  cancellation,
}: {
  cancellation: CancellationView;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a cancellation.");
      return;
    }
    startTransition(async () => {
      const result = await decideLeaveCancellationAction(
        cancellation.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "approve"
            ? "Cancellation approved — the leave has been reversed."
            : "Cancellation rejected — the approved leave stands.",
        );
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
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Leave cancellation</DialogTitle>
          <DialogDescription>
            {cancellation.employeeName} · requested{" "}
            {cancellation.requestedLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Fact label="Leave type" value={cancellation.typeName} />
            <Fact label="Approved period" value={cancellation.rangeLabel} />
            <Fact label="Chargeable" value={cancellation.amountLabel} />
          </div>
          <Fact label="Cancellation reason" value={cancellation.cancelReason} />
          <NoteField
            id={`cancel-note-${cancellation.id}`}
            note={note}
            onChange={setNote}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve cancellation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Attendance corrections
// ---------------------------------------------------------------------------

export interface CorrectionView {
  id: string;
  employeeName: string;
  dateLabel: string;
  changes: { field: string; from: string; to: string }[];
  reason: string;
  requestedLabel: string;
}

export function CorrectionReviewDialog({
  correction,
}: {
  correction: CorrectionView;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a correction.");
      return;
    }
    startTransition(async () => {
      const result = await decideAttendanceCorrectionAction(
        correction.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "approve"
            ? "Attendance correction applied."
            : "Attendance correction rejected.",
        );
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
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Attendance correction</DialogTitle>
          <DialogDescription>
            {correction.employeeName} · {correction.dateLabel} · requested{" "}
            {correction.requestedLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="overflow-hidden rounded-lg border text-sm">
            <div className="grid grid-cols-3 gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span>Field</span>
              <span>Recorded</span>
              <span>Requested</span>
            </div>
            {correction.changes.map((change) => (
              <div
                key={change.field}
                className="grid grid-cols-3 gap-2 border-b px-3 py-2 last:border-b-0"
              >
                <span className="break-words text-muted-foreground">
                  {change.field}
                </span>
                <span className="break-words">{change.from}</span>
                <span className="break-words font-medium">{change.to}</span>
              </div>
            ))}
          </div>
          <Fact label="Reason" value={correction.reason} />
          <NoteField
            id={`correction-note-${correction.id}`}
            note={note}
            onChange={setNote}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve correction"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Overtime
// ---------------------------------------------------------------------------

export interface OvertimeView {
  id: string;
  employeeName: string;
  typeName: string;
  dateLabel: string;
  minutesLabel: string;
  reason: string;
  toilConvertible: boolean;
}

export function OvertimeReviewDialog({ request }: { request: OvertimeView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [convertToToil, setConvertToToil] = useState(false);
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject an overtime request.");
      return;
    }
    startTransition(async () => {
      const result = await decideOvertimeAction(
        request.id,
        action,
        action === "approve" && convertToToil,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "reject"
            ? "Overtime request rejected."
            : convertToToil
              ? "Overtime approved and converted to time off in lieu."
              : "Overtime request approved.",
        );
        setOpen(false);
        setNote("");
        setConvertToToil(false);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Overtime request</DialogTitle>
          <DialogDescription>
            {request.employeeName} · {request.dateLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Fact label="Overtime type" value={request.typeName} />
            <Fact label="Planned time" value={request.minutesLabel} />
          </div>
          <Fact label="Reason" value={request.reason} />
          <div className="flex items-start gap-2">
            <Checkbox
              id={`toil-${request.id}`}
              checked={convertToToil}
              disabled={!request.toilConvertible}
              onCheckedChange={(checked) => setConvertToToil(checked === true)}
            />
            <div className="grid gap-0.5">
              <Label htmlFor={`toil-${request.id}`}>
                Convert to time off in lieu
              </Label>
              <p className="text-xs text-muted-foreground">
                {request.toilConvertible
                  ? "Credits TOIL hours instead of paid overtime."
                  : "This overtime type cannot convert to TOIL."}
              </p>
            </div>
          </div>
          <NoteField
            id={`overtime-note-${request.id}`}
            note={note}
            onChange={setNote}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Shift swaps
// ---------------------------------------------------------------------------

export interface SwapView {
  id: string;
  status: string;
  requesterName: string;
  targetName: string;
  dateLabel: string;
  shiftLabel: string | null;
  reason: string | null;
  createdLabel: string;
}

export function SwapReviewDialog({ swap }: { swap: SwapView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const actionable = swap.status === "accepted";

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a swap.");
      return;
    }
    startTransition(async () => {
      const result = await decideShiftSwapAction(
        swap.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "approve"
            ? "Shift swap approved — the roster has been exchanged."
            : "Shift swap rejected.",
        );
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
          {actionable ? "Review" : "View"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Shift swap</DialogTitle>
          <DialogDescription>
            {swap.requesterName} → {swap.targetName} · raised{" "}
            {swap.createdLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Fact label="Shift date" value={swap.dateLabel} />
            <Fact label="Shift" value={swap.shiftLabel} />
          </div>
          <Fact label="Reason" value={swap.reason} />
          {actionable ? (
            <NoteField
              id={`swap-note-${swap.id}`}
              note={note}
              onChange={setNote}
            />
          ) : (
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              <Badge variant="secondary">Pending</Badge>
              Waiting for the swap partner to accept before it can be
              approved.
            </div>
          )}
        </div>
        {actionable ? (
          <DialogFooter className="gap-2">
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => decide("reject")}
            >
              {pending ? "Working…" : "Reject"}
            </Button>
            <Button disabled={pending} onClick={() => decide("approve")}>
              {pending ? "Working…" : "Approve swap"}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
