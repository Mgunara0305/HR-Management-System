"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

import { acknowledgeReviewAction } from "@/domains/performance/actions";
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
 * The employee's own acknowledgement of a review that has been shared with
 * them. Acknowledging is not agreeing — whatever is written here is stored
 * with the review and cannot be edited away afterwards.
 */
export function AcknowledgeReviewButton({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CheckCircle2 className="size-4" aria-hidden />
          Acknowledge this review
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Acknowledge this review</DialogTitle>
          <DialogDescription>
            This records that you have seen the review. It does not mean you
            agree with it. Anything you write is kept with the review and shown
            to the people who can see it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="my-acknowledgement">
            Your comment <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="my-acknowledgement"
            rows={5}
            maxLength={4000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Anything you want recorded alongside this review — including where you disagree"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Not yet
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await acknowledgeReviewAction(reviewId, comment);
                if (result.ok) {
                  toast.success("Review acknowledged.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Saving…" : "Acknowledge"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
