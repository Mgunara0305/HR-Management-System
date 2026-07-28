"use client";

import { useState, useTransition } from "react";
import { Check, UserCog, X } from "lucide-react";
import { toast } from "sonner";

import {
  completeOnboardingTaskAction,
  reassignOnboardingTaskAction,
  waiveOnboardingTaskAction,
} from "@/domains/onboarding/actions";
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
import { OWNER_ROLE_OPTIONS, selectClass } from "../format";

export interface DocumentOption {
  id: string;
  label: string;
}

export interface OwnerOption {
  id: string;
  label: string;
}

/**
 * Complete a task. Two rules are left to the database and their messages are
 * shown verbatim: evidence is required for tasks marked as needing it, and a
 * task whose predecessor is still outstanding is refused.
 */
export function CompleteTaskDialog({
  taskId,
  title,
  requiresEvidence,
  evidenceNote,
  documents,
  waitingOn,
}: {
  taskId: string;
  title: string;
  requiresEvidence: boolean;
  evidenceNote: string | null;
  documents: DocumentOption[];
  waitingOn: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [documentId, setDocumentId] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, startTransition] = useTransition();

  const complete = () => {
    startTransition(async () => {
      const result = await completeOnboardingTaskAction(
        taskId,
        documentId || null,
        notes || null,
      );
      if (result.ok) {
        toast.success("Task completed.");
        setOpen(false);
        setDocumentId("");
        setNotes("");
      } else {
        // Surfaced word for word: the database refuses, for example, a task
        // whose evidence is missing or whose predecessor is not finished.
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <Check className="size-3" aria-hidden />
          Complete
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Complete this task?</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {waitingOn ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              This task waits on “{waitingOn}”. Until that one is completed or
              waived, the database will refuse this completion.
            </p>
          ) : null}

          {requiresEvidence ? (
            <div className="grid gap-2">
              <Label htmlFor={`evidence-${taskId}`}>
                Evidence document{" "}
                <span className="text-muted-foreground">(required)</span>
              </Label>
              <select
                id={`evidence-${taskId}`}
                value={documentId}
                onChange={(event) => setDocumentId(event.target.value)}
                disabled={documents.length === 0}
                className={selectClass}
              >
                <option value="">
                  {documents.length === 0
                    ? "This employee has no documents on file"
                    : "Select a document…"}
                </option>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {evidenceNote ??
                  "This task cannot be completed until an evidence document is attached."}
              </p>
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`notes-${taskId}`}>
              Notes <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={`notes-${taskId}`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Anything worth recording against this task…"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button disabled={pending} onClick={complete}>
            {pending ? "Completing…" : "Complete task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Waive a task that does not apply to this hire. The database requires a
 * reason of at least five characters and says so itself if one is missing.
 */
export function WaiveTaskDialog({
  taskId,
  title,
  isMandatory,
}: {
  taskId: string;
  title: string;
  isMandatory: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  const waive = () => {
    startTransition(async () => {
      const result = await waiveOnboardingTaskAction(taskId, reason);
      if (result.ok) {
        toast.success("Task waived.");
        setOpen(false);
        setReason("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs">
          <X className="size-3" aria-hidden />
          Waive
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Waive this task?</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {isMandatory ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              This task is marked mandatory on the template. Waiving it counts
              towards the plan being finished, so the reason below is the only
              record of why it was skipped.
            </p>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor={`waive-${taskId}`}>
              Reason <span className="text-muted-foreground">(required)</span>
            </Label>
            <Textarea
              id={`waive-${taskId}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Why this task does not apply to this hire…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button variant="destructive" disabled={pending} onClick={waive}>
            {pending ? "Waiving…" : "Waive task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Move a task to a different owner. The role decides who is accountable; the
 * named employee, when set, is the person the database lets update the task.
 */
export function ReassignTaskDialog({
  taskId,
  title,
  currentRole,
  currentOwnerId,
  employees,
}: {
  taskId: string;
  title: string;
  currentRole: string;
  currentOwnerId: string | null;
  employees: OwnerOption[];
}) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(currentRole);
  const [ownerId, setOwnerId] = useState(currentOwnerId ?? "");
  const [pending, startTransition] = useTransition();

  const reassign = () => {
    startTransition(async () => {
      const result = await reassignOnboardingTaskAction(
        taskId,
        role,
        ownerId || null,
      );
      if (result.ok) {
        toast.success("Task reassigned.");
        setOpen(false);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs">
          <UserCog className="size-3" aria-hidden />
          Reassign
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Reassign this task</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`role-${taskId}`}>Owning role</Label>
            <select
              id={`role-${taskId}`}
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={selectClass}
            >
              {OWNER_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`owner-${taskId}`}>
              Named owner{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <select
              id={`owner-${taskId}`}
              value={ownerId}
              onChange={(event) => setOwnerId(event.target.value)}
              className={selectClass}
            >
              <option value="">No named owner — the role handles it</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              A named owner can complete this task themselves, without holding
              the onboarding administration permission.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button disabled={pending} onClick={reassign}>
            {pending ? "Saving…" : "Reassign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
