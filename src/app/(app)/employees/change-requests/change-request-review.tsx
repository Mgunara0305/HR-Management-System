"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { decideChangeRequestAction } from "@/domains/employees/change-actions";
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

/** Serialisable view of a change request, prepared by the server page. */
export interface ChangeRequestView {
  id: string;
  status: string;
  requestTypeLabel: string;
  createdAtLabel: string;
  effectiveDateLabel: string;
  reason: string | null;
  decisionNote: string | null;
  decidedAtLabel: string | null;
  employeeId: string;
  employeeName: string;
  requesterName: string;
  currentValues: Record<string, unknown>;
  requestedValues: Record<string, unknown>;
}

function humaniseKey(key: string): string {
  const label = key.replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Review dialog: current vs requested diff plus approve/reject for pending
 * requests. Decisions call decideChangeRequestAction inside a transition
 * (same pattern as ArchiveCompanyButton).
 */
export function ChangeRequestReviewDialog({
  request,
}: {
  request: ChangeRequestView;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const isPending = request.status === "pending";

  const keys = [
    ...new Set([
      ...Object.keys(request.currentValues),
      ...Object.keys(request.requestedValues),
    ]),
  ].sort();

  const decide = (decision: "approve" | "reject") => {
    const trimmed = note.trim();
    if (decision === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a request.");
      return;
    }
    startTransition(async () => {
      const result = await decideChangeRequestAction(
        request.id,
        decision,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          decision === "approve"
            ? "Change request approved and applied."
            : "Change request rejected.",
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
          {isPending ? "Review" : "View"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{request.requestTypeLabel}</DialogTitle>
          <DialogDescription>
            For {request.employeeName} · requested by {request.requesterName}{" "}
            on {request.createdAtLabel} · effective{" "}
            {request.effectiveDateLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 text-sm">
          <div className="overflow-hidden rounded-lg border">
            <div className="grid grid-cols-3 gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span>Field</span>
              <span>Current</span>
              <span>Requested</span>
            </div>
            {keys.length === 0 ? (
              <p className="px-3 py-2 text-muted-foreground">
                No field changes were recorded.
              </p>
            ) : (
              keys.map((key) => {
                const current = renderValue(request.currentValues[key]);
                const requested = renderValue(request.requestedValues[key]);
                const changed = current !== requested;
                return (
                  <div
                    key={key}
                    className="grid grid-cols-3 gap-2 border-b px-3 py-2 last:border-b-0"
                  >
                    <span className="break-words text-muted-foreground">
                      {humaniseKey(key)}
                    </span>
                    <span className="break-words">{current}</span>
                    <span
                      className={
                        changed ? "break-words font-medium" : "break-words"
                      }
                    >
                      {requested}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {request.reason ? (
            <div className="grid gap-1">
              <span className="font-medium">Reason</span>
              <p className="text-muted-foreground">{request.reason}</p>
            </div>
          ) : null}

          {!isPending && request.decisionNote ? (
            <div className="grid gap-1">
              <span className="font-medium">Decision note</span>
              <p className="text-muted-foreground">{request.decisionNote}</p>
            </div>
          ) : null}
          {!isPending && request.decidedAtLabel ? (
            <p className="text-xs text-muted-foreground">
              Decided on {request.decidedAtLabel}.
            </p>
          ) : null}

          {isPending ? (
            <div className="grid gap-2">
              <Label htmlFor={`decision-note-${request.id}`}>
                Decision note{" "}
                <span className="text-muted-foreground">
                  (required to reject)
                </span>
              </Label>
              <Textarea
                id={`decision-note-${request.id}`}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Add a short note for the requester…"
                maxLength={500}
              />
            </div>
          ) : null}
        </div>

        {isPending ? (
          <DialogFooter className="gap-2">
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => decide("reject")}
            >
              {pending ? "Working…" : "Reject"}
            </Button>
            <Button disabled={pending} onClick={() => decide("approve")}>
              {pending ? "Working…" : "Approve and apply"}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
