"use client";

import { useState, useTransition } from "react";
import { ShieldCheck, ListChecks } from "lucide-react";
import { toast } from "sonner";

import {
  approveRetentionRunAction,
  requestRetentionRunAction,
} from "@/domains/recruitment/retention-actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/**
 * Request and approve, as two separate acts by two separate people.
 *
 * The approve button is not merely hidden from the requester — the database
 * refuses them. Hiding it would make this a UI convention; refusing makes it a
 * rule. The button is disabled here so the reason is visible rather than the
 * control simply being absent, which reads as a bug.
 */
export function RetentionControls({
  hasPolicy,
  eligibleCount,
  pendingRun,
}: {
  hasPolicy: boolean;
  eligibleCount: number;
  pendingRun: {
    id: string;
    requestedByName: string;
    requestedByYou: boolean;
    eligibleCount: number;
    asOf: string;
  } | null;
}) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");

  const request = () => {
    startTransition(async () => {
      const result = await requestRetentionRunAction({});
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        "The list has been submitted for approval. Nothing is deleted until somebody else reviews it.",
      );
    });
  };

  const approve = () => {
    if (!pendingRun) return;
    startTransition(async () => {
      const result = await approveRetentionRunAction({
        runId: pendingRun.id,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        "Approved. The scheduled job will carry it out, re-checking every exemption first.",
      );
      setNote("");
    });
  };

  if (pendingRun) {
    return (
      <Alert>
        <ListChecks className="size-4" aria-hidden />
        <AlertTitle>
          A run is waiting for approval — {pendingRun.eligibleCount} record
          {pendingRun.eligibleCount === 1 ? "" : "s"} as at {pendingRun.asOf}
        </AlertTitle>
        <AlertDescription className="space-y-3">
          <p>
            Requested by {pendingRun.requestedByName}. Read the two lists below
            before approving: once the job runs, anonymisation cannot be undone
            from the application, only from the archive.
          </p>

          {pendingRun.requestedByYou ? (
            <p className="font-medium">
              You requested this run, so you cannot approve it. Somebody else
              with recruitment administration has to review the list.
            </p>
          ) : (
            <>
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What you checked before approving (optional, but it is what somebody reads in a year's time)"
                rows={2}
              />
              <Button onClick={approve} disabled={pending}>
                <ShieldCheck className="mr-2 size-4" aria-hidden />
                {pending ? "Approving…" : "Approve this run"}
              </Button>
            </>
          )}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        onClick={request}
        disabled={pending || !hasPolicy || eligibleCount === 0}
      >
        <ListChecks className="mr-2 size-4" aria-hidden />
        {pending
          ? "Preparing…"
          : `Submit ${eligibleCount} record${eligibleCount === 1 ? "" : "s"} for approval`}
      </Button>
      <p className="text-muted-foreground text-sm">
        {!hasPolicy
          ? "A retention policy has to exist first."
          : eligibleCount === 0
            ? "Nothing has passed its retention period."
            : "This creates a list for somebody else to review. It deletes nothing."}
      </p>
    </div>
  );
}
