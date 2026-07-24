"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import {
  Archive,
  ArchiveRestore,
  CalendarPlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import type { PublicHolidayRow, WorkingCalendarRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  addPublicHolidayAction,
  archiveWorkingCalendarAction,
  createWorkingCalendarAction,
  deletePublicHolidayAction,
  updateWorkingCalendarAction,
} from "@/domains/organisation/calendar-actions";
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
import { FieldErrors, FormError } from "@/components/forms/form-message";

const WEEKDAYS = [
  { name: "working_0", label: "Sunday" },
  { name: "working_1", label: "Monday" },
  { name: "working_2", label: "Tuesday" },
  { name: "working_3", label: "Wednesday" },
  { name: "working_4", label: "Thursday" },
  { name: "working_5", label: "Friday" },
  { name: "working_6", label: "Saturday" },
] as const;

/** Monday to Friday working by default for new calendars. */
const DEFAULT_WORKING = [false, true, true, true, true, true, false];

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

function WeekdayCheckboxes({ defaults }: { defaults: boolean[] }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">Working days</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WEEKDAYS.map((day, index) => (
          <label
            key={day.name}
            className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm"
          >
            <input
              type="checkbox"
              name={day.name}
              defaultChecked={defaults[index] ?? false}
              className="size-4 accent-primary"
            />
            {day.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Working calendars ------------------------------------------------------------

export function CreateWorkingCalendarDialog({
  companyId,
}: {
  companyId: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createWorkingCalendarAction, undefined);
  useCloseOnSuccess(state, setOpen, "Calendar created.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New calendar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New working calendar</DialogTitle>
          <DialogDescription>
            Defines which weekdays count as working days for scheduling and
            leave.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="calendar-name">Name</Label>
              <Input id="calendar-name" name="name" required />
              <FieldErrors errors={field("name")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="calendar-code">Code</Label>
              <Input
                id="calendar-code"
                name="code"
                required
                placeholder="e.g. STD"
              />
              <FieldErrors errors={field("code")} />
            </div>
          </div>
          <WeekdayCheckboxes defaults={DEFAULT_WORKING} />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_default"
              className="size-4 accent-primary"
            />
            Use as the company default calendar
          </label>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create calendar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditWorkingCalendarDialog({
  calendar,
  workingDays,
}: {
  calendar: WorkingCalendarRow;
  workingDays: boolean[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateWorkingCalendarAction, undefined);
  useCloseOnSuccess(state, setOpen, "Calendar updated.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${calendar.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit working calendar</DialogTitle>
          <DialogDescription>
            {calendar.name} ({calendar.code})
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={calendar.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="calendar-edit-name">Name</Label>
            <Input
              id="calendar-edit-name"
              name="name"
              required
              defaultValue={calendar.name}
            />
            <FieldErrors errors={field("name")} />
          </div>
          <WeekdayCheckboxes defaults={workingDays} />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_default"
              defaultChecked={calendar.is_default}
              className="size-4 accent-primary"
            />
            Use as the company default calendar
          </label>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ArchiveWorkingCalendarButton({
  calendar,
}: {
  calendar: Pick<WorkingCalendarRow, "id" | "name" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !calendar.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${calendar.name}`}
        >
          {archiving ? (
            <Archive className="size-4" aria-hidden />
          ) : (
            <ArchiveRestore className="size-4" aria-hidden />
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {archiving ? "Archive calendar?" : "Restore calendar?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${calendar.name} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${calendar.name} will become active again.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant={archiving ? "destructive" : "default"}
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await archiveWorkingCalendarAction(
                  calendar.id,
                  archiving,
                );
                if (result.ok) {
                  toast.success(
                    archiving ? "Calendar archived." : "Calendar restored.",
                  );
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Working…" : archiving ? "Archive" : "Restore"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Public holidays -----------------------------------------------------------------

export function AddPublicHolidayDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(addPublicHolidayAction, undefined);
  useCloseOnSuccess(state, setOpen, "Holiday added.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlus className="size-4" aria-hidden />
          Add holiday
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add public holiday</DialogTitle>
          <DialogDescription>
            Holidays are configuration; leave and payroll rules read them, they
            are never hardcoded.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="holiday-date">Date</Label>
              <Input id="holiday-date" name="holiday_date" type="date" required />
              <FieldErrors errors={field("holiday_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="holiday-name">Name</Label>
              <Input
                id="holiday-name"
                name="name"
                required
                placeholder="e.g. Independence Day"
              />
              <FieldErrors errors={field("name")} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_paid"
              defaultChecked
              className="size-4 accent-primary"
            />
            Paid holiday
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_recurring_annual"
              className="size-4 accent-primary"
            />
            Recurs every year on this date
          </label>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add holiday"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeletePublicHolidayButton({
  holiday,
}: {
  holiday: Pick<PublicHolidayRow, "id" | "name" | "holiday_date">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${holiday.name}`}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove holiday?</DialogTitle>
          <DialogDescription>
            {holiday.name} on {holiday.holiday_date} will be removed from the
            company holiday list. The removal is recorded in the audit log.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await deletePublicHolidayAction(holiday.id);
                if (result.ok) {
                  toast.success("Holiday removed.");
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
