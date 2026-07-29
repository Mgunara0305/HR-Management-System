"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { toast } from "sonner";

import {
  approveLetterAction,
  issueLetterAction,
  voidLetterAction,
} from "@/domains/letters/actions";
import { VOID_REASON_MIN } from "@/domains/letters/format";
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

/** Print the letter itself. Everything else on the page is hidden by CSS. */
export function PrintLetterButton() {
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden />
      Print
    </Button>
  );
}

/**
 * Approve a letter that is waiting for it, then issue it.
 *
 * Issuing is the moment the statement is made. After it, the text is frozen —
 * the trigger refuses any change to the body, subject or employee.
 */
export function IssueLetterControls({
  letterId,
  status,
}: {
  letterId: string;
  status: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  if (status === "pending_approval") {
    return (
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await approveLetterAction(letterId);
            if (result.ok) {
              toast.success("Letter approved. It can now be issued.");
              router.refresh();
            } else {
              toast.error(result.message);
            }
          })
        }
      >
        {pending ? "Approving…" : "Approve for issue"}
      </Button>
    );
  }

  if (status !== "approved") return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Issue letter</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue this letter?</DialogTitle>
          <DialogDescription>
            Issuing records that this letter has gone out, and freezes it. The
            text cannot be edited afterwards — a letter that turns out to be
            wrong is voided with a reason and a corrected one is generated
            afresh. Read it through before issuing.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await issueLetterAction(letterId);
                if (result.ok) {
                  toast.success("Letter issued.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Issuing…" : "Issue letter"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Void a letter, with a reason.
 *
 * This is the only way to withdraw a statement already made. The letter stays
 * on the record, marked void, and the stored text is never rewritten.
 */
export function VoidLetterDialog({
  letterId,
  issued,
}: {
  letterId: string;
  issued: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">Void letter</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Void this letter?</DialogTitle>
          <DialogDescription>
            {issued
              ? "This letter has been issued, so somebody may be relying on it. Voiding does not erase it: it stays on the record marked void, with the reason, and a corrected letter is generated separately."
              : "The letter stays on the record marked void, with the reason. A corrected one is generated separately."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`void-reason-${letterId}`}>
            Reason{" "}
            <span className="text-muted-foreground">
              (required, at least {VOID_REASON_MIN} characters)
            </span>
          </Label>
          <Textarea
            id={`void-reason-${letterId}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="What is wrong with this letter…"
          />
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              const trimmed = reason.trim();
              if (trimmed.length < VOID_REASON_MIN) {
                toast.error(
                  `Give a reason of at least ${VOID_REASON_MIN} characters.`,
                );
                return;
              }
              startTransition(async () => {
                const result = await voidLetterAction(letterId, trimmed);
                if (result.ok) {
                  toast.success("Letter voided.");
                  setOpen(false);
                  setReason("");
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Voiding…" : "Void letter"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
