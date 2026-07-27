"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Archive } from "lucide-react";
import { toast } from "sonner";

import { archiveEmployeeAction } from "@/domains/employees/actions";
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
import { FieldErrors } from "@/components/forms/form-message";

export function ArchiveEmployeeDialog({
  employeeId,
  employeeName,
}: {
  employeeId: string;
  employeeName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string[] | undefined>();
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setReason("");
          setReasonError(undefined);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          <Archive className="size-4" aria-hidden />
          Archive
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Archive {employeeName}?</DialogTitle>
          <DialogDescription>
            The record is marked terminated and hidden from active lists. Nothing
            is deleted — history, documents, and audit entries are preserved.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="archive-reason">Reason (required)</Label>
          <Textarea
            id="archive-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (e.target.value.trim()) setReasonError(undefined);
            }}
            placeholder="e.g. Resignation effective end of month"
            rows={3}
            required
            aria-invalid={Boolean(reasonError)}
          />
          <FieldErrors errors={reasonError} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!reason.trim()) {
                setReasonError(["A reason is required to archive an employee."]);
                return;
              }
              startTransition(async () => {
                const result = await archiveEmployeeAction(employeeId, reason.trim());
                if (result.ok) {
                  toast.success("Employee archived.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Archiving…" : "Archive employee"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
