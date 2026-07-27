"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  addEmployeeNoteAction,
  archiveEmployeeNoteAction,
} from "@/domains/employees/note-actions";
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

function useCloseOnSuccess(
  state: ActionResult | undefined,
  setOpen: (open: boolean) => void,
  successMessage: string,
) {
  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      toast.success(successMessage);
    }
  }, [state, setOpen, successMessage]);
}

export function AddNoteDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addEmployeeNoteAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Note added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add note
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add HR note</DialogTitle>
          <DialogDescription>
            Notes are visible to HR only — the employee never sees them.
            Confidential notes need an extra permission to read.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-1.5">
            <Label htmlFor="note-text">Note</Label>
            <Textarea
              id="note-text"
              name="note"
              rows={5}
              required
              aria-invalid={Boolean(failure?.fieldErrors?.note?.length)}
            />
            <FieldErrors errors={failure?.fieldErrors?.note} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_confidential" className="size-4 accent-primary" />
            Confidential
          </label>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add note"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ArchiveNoteButton({
  noteId,
  employeeId,
}: {
  noteId: string;
  employeeId: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Archive note">
          <Archive className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Archive this note?</DialogTitle>
          <DialogDescription>
            The note stays on record but is shown dimmed as archived.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await archiveEmployeeNoteAction(noteId, employeeId);
                if (r.ok) { toast.success("Note archived."); setOpen(false); }
                else toast.error(r.message);
              })
            }
          >
            {pending ? "Archiving…" : "Archive note"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
