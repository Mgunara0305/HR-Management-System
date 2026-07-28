"use client";

import { useState, useTransition } from "react";
import { Plus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import {
  nominateForSessionAction,
  setSessionStatusAction,
} from "@/domains/training/actions";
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
import type { Option } from "../../training-forms";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * Nominate someone onto a session.
 *
 * The database owns capacity: it raises when the places are gone, with the
 * numbers in the message. Rather than pre-empting that with a count of our own
 * — which would be stale the moment two people book at once — the refusal is
 * shown as it came back, and the waitlist is offered as the next step.
 */
export function NominateDialog({
  sessionId,
  employees,
}: {
  sessionId: string;
  employees: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [fullMessage, setFullMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const close = () => {
    setOpen(false);
    setEmployeeId("");
    setFullMessage(null);
  };

  const nominate = (status: "nominated" | "waitlisted") => {
    if (!employeeId) {
      toast.error("Choose an employee first.");
      return;
    }
    startTransition(async () => {
      const result = await nominateForSessionAction(sessionId, employeeId, status);
      if (result.ok) {
        toast.success(
          status === "waitlisted" ? "Added to the waitlist." : "Employee nominated.",
        );
        close();
        return;
      }
      if (result.code === "CONFLICT" && status === "nominated") {
        // Keep the dialog open with the database's own wording, and offer the
        // waitlist as the alternative the message points to.
        setFullMessage(result.message);
        return;
      }
      toast.error(result.message);
    });
  };

  if (employees.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled title="No employees available to nominate">
        <Plus className="size-4" aria-hidden />
        Nominate
      </Button>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setEmployeeId("");
          setFullMessage(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Nominate
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nominate for this session</DialogTitle>
          <DialogDescription>
            A nomination holds a place until it is confirmed or withdrawn. If the
            session is full, the employee can go on the waitlist instead and be
            confirmed if a place is released.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor={`nominate-${sessionId}`}>Employee</Label>
          <select
            id={`nominate-${sessionId}`}
            className={selectClass}
            value={employeeId}
            onChange={(event) => {
              setEmployeeId(event.target.value);
              setFullMessage(null);
            }}
          >
            <option value="" disabled>
              Select an employee…
            </option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.label}
              </option>
            ))}
          </select>
        </div>

        {fullMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
              <p>{fullMessage}</p>
              <p className="mt-1 text-xs">
                Add this employee to the waitlist and confirm them if a place is
                released.
              </p>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={close}>
            Cancel
          </Button>
          {fullMessage ? (
            <Button variant="outline" disabled={pending} onClick={() => nominate("waitlisted")}>
              {pending ? "Working…" : "Add to waitlist"}
            </Button>
          ) : null}
          <Button disabled={pending} onClick={() => nominate("nominated")}>
            {pending ? "Nominating…" : "Nominate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Move a session through its lifecycle. Only the transitions that make sense
 * from the current status are offered, so no control here can fail for a
 * reason the page already knows about.
 */
export function SessionStatusActions({
  sessionId,
  status,
}: {
  sessionId: string;
  status: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  const live = status === "scheduled" || status === "in_progress" || status === "postponed";
  if (!live) return null;

  const move = (next: "in_progress" | "completed" | "postponed") => {
    startTransition(async () => {
      const result = await setSessionStatusAction(sessionId, next);
      if (result.ok) toast.success("Session updated.");
      else toast.error(result.message);
    });
  };

  return (
    <div className="flex flex-wrap gap-2">
      {status === "scheduled" || status === "postponed" ? (
        <Button variant="outline" size="sm" disabled={pending} onClick={() => move("in_progress")}>
          {pending ? "Working…" : "Mark in progress"}
        </Button>
      ) : null}
      {status === "in_progress" ? (
        <Button variant="outline" size="sm" disabled={pending} onClick={() => move("completed")}>
          {pending ? "Working…" : "Mark completed"}
        </Button>
      ) : null}
      {status === "scheduled" ? (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => move("postponed")}>
          Postpone
        </Button>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="destructive" size="sm">
            Cancel session
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Cancel this session?</DialogTitle>
            <DialogDescription>
              Enrolments stay on the record so the history is intact. The reason
              is stored on the session and in the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`cancel-${sessionId}`}>
              Reason <span className="text-muted-foreground">(required)</span>
            </Label>
            <Textarea
              id={`cancel-${sessionId}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Why the session is not going ahead…"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Keep session
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                const trimmed = reason.trim();
                if (trimmed.length < 5) {
                  toast.error("Say why the session is being cancelled.");
                  return;
                }
                startTransition(async () => {
                  const result = await setSessionStatusAction(
                    sessionId,
                    "cancelled",
                    trimmed,
                  );
                  if (result.ok) {
                    toast.success("Session cancelled.");
                    setOpen(false);
                    setReason("");
                  } else {
                    toast.error(result.message);
                  }
                });
              }}
            >
              {pending ? "Cancelling…" : "Cancel session"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
