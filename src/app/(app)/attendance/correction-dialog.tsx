"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { requestAttendanceCorrectionAction } from "@/domains/attendance/actions";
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
import { FieldErrors, FormError } from "@/components/forms/form-message";
import { humanise } from "./format";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs";

/** Statuses defined on attendance_records. */
const RECORD_STATUSES = [
  "present",
  "absent",
  "late",
  "on_leave",
  "sick",
  "remote",
  "travel",
  "training",
  "public_holiday",
  "rest_day",
  "suspended",
  "authorised_absence",
  "unauthorised_absence",
  "partial",
  "missing_clock_in",
  "missing_clock_out",
  "exception",
] as const;

/** ISO timestamp → value for a datetime-local input, in the browser zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export interface CorrectionRecord {
  id: string;
  dateLabel: string;
  clockIn: string | null;
  clockOut: string | null;
  status: string;
}

/** Ask a manager / HR to correct one day's attendance record. */
export function RequestCorrectionDialog({
  record,
}: {
  record: CorrectionRecord;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await requestAttendanceCorrectionAction(prev, formData);
    if (result.ok) {
      toast.success("Correction requested — it now awaits review.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Request correction
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request a correction</DialogTitle>
          <DialogDescription>
            {record.dateLabel} — a manager or HR will review your request.
            Raw clock events are never changed.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="record_id" value={record.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`cor-in-${record.id}`}>Clock in</Label>
              <Input
                id={`cor-in-${record.id}`}
                name="clock_in"
                type="datetime-local"
                defaultValue={toLocalInput(record.clockIn)}
              />
              <FieldErrors errors={failure?.fieldErrors?.clock_in} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`cor-out-${record.id}`}>Clock out</Label>
              <Input
                id={`cor-out-${record.id}`}
                name="clock_out"
                type="datetime-local"
                defaultValue={toLocalInput(record.clockOut)}
              />
              <FieldErrors errors={failure?.fieldErrors?.clock_out} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`cor-status-${record.id}`}>
              Status{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <select
              id={`cor-status-${record.id}`}
              name="status"
              defaultValue=""
              className={SELECT_CLASS}
            >
              <option value="">
                Keep current status ({humanise(record.status)})
              </option>
              {RECORD_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {humanise(status)}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.status} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`cor-reason-${record.id}`}>Reason</Label>
            <Textarea
              id={`cor-reason-${record.id}`}
              name="reason"
              required
              minLength={5}
              maxLength={500}
              placeholder="Explain what was wrong, e.g. the device did not register my clock out."
            />
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
