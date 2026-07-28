"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { ShiftTemplateRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  createRosterAction,
  decideShiftSwapAction,
} from "@/domains/attendance/actions";
import {
  archiveShiftTemplateAction,
  createShiftTemplateAction,
  updateShiftTemplateAction,
} from "@/domains/attendance/shift-actions";
import { cn } from "@/lib/utils";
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

export interface DepartmentOption {
  id: string;
  name: string;
}

/** Native <select> styled to match the shadcn Input (branch-forms exemplar). */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:*:bg-popover",
        className,
      )}
      {...props}
    />
  );
}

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

// Shift templates -------------------------------------------------------------

const SHIFT_KINDS = [
  { value: "fixed", label: "Fixed" },
  { value: "rotating", label: "Rotating" },
  { value: "night", label: "Night" },
  { value: "split", label: "Split" },
  { value: "weekend", label: "Weekend" },
  { value: "on_call", label: "On call" },
  { value: "standby", label: "Standby" },
];

function ShiftTemplateFields({
  failure,
  defaults,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<ShiftTemplateRow>;
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="st-code">Code</Label>
        <Input
          id="st-code"
          name="code"
          required
          placeholder="e.g. DAY"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-name">Name</Label>
        <Input
          id="st-name"
          name="name"
          required
          placeholder="e.g. Day shift"
          defaultValue={defaults?.name ?? ""}
        />
        <FieldErrors errors={field("name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-kind">Kind</Label>
        <NativeSelect
          id="st-kind"
          name="kind"
          required
          defaultValue={defaults?.kind ?? "fixed"}
        >
          {SHIFT_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("kind")} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-2">
          <Label htmlFor="st-start">Start</Label>
          <Input
            id="st-start"
            name="start_time"
            type="time"
            required
            defaultValue={defaults?.start_time?.slice(0, 5) ?? ""}
          />
          <FieldErrors errors={field("start_time")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="st-end">End</Label>
          <Input
            id="st-end"
            name="end_time"
            type="time"
            required
            defaultValue={defaults?.end_time?.slice(0, 5) ?? ""}
          />
          <FieldErrors errors={field("end_time")} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-break">Break minutes</Label>
        <Input
          id="st-break"
          name="break_minutes"
          type="number"
          min={0}
          max={480}
          required
          defaultValue={defaults?.break_minutes ?? 60}
        />
        <FieldErrors errors={field("break_minutes")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-ot">Overtime after (minutes)</Label>
        <Input
          id="st-ot"
          name="overtime_after_minutes"
          type="number"
          min={0}
          max={720}
          placeholder="Blank = no automatic overtime"
          defaultValue={defaults?.overtime_after_minutes ?? ""}
        />
        <FieldErrors errors={field("overtime_after_minutes")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-grace-in">Grace in (minutes)</Label>
        <Input
          id="st-grace-in"
          name="grace_in_minutes"
          type="number"
          min={0}
          max={120}
          required
          defaultValue={defaults?.grace_in_minutes ?? 10}
        />
        <FieldErrors errors={field("grace_in_minutes")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="st-grace-out">Grace out (minutes)</Label>
        <Input
          id="st-grace-out"
          name="grace_out_minutes"
          type="number"
          min={0}
          max={120}
          required
          defaultValue={defaults?.grace_out_minutes ?? 10}
        />
        <FieldErrors errors={field("grace_out_minutes")} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          name="paid_break"
          defaultChecked={defaults?.paid_break ?? false}
          className="size-4 accent-primary"
        />
        Break is paid (not deducted from worked time)
      </label>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        An end time at or before the start time marks the shift as crossing
        midnight.
      </p>
    </div>
  );
}

export function CreateShiftTemplateDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createShiftTemplateAction, undefined);
  useCloseOnSuccess(state, setOpen, "Shift template created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" aria-hidden />
          New template
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New shift template</DialogTitle>
          <DialogDescription>
            A reusable shift definition — rosters assign these to employee days.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <ShiftTemplateFields failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditShiftTemplateDialog({ template }: { template: ShiftTemplateRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateShiftTemplateAction, undefined);
  useCloseOnSuccess(state, setOpen, "Shift template updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${template.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit shift template</DialogTitle>
          <DialogDescription>
            {template.name} — changes affect future derivations only.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={template.id} />
          <FormError message={failure?.message} />
          <ShiftTemplateFields failure={failure} defaults={template} />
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

export function ArchiveShiftTemplateButton({
  template,
}: {
  template: Pick<ShiftTemplateRow, "id" | "name" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !template.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${template.name}`}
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
            {archiving ? "Archive shift template?" : "Restore shift template?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${template.name} will no longer be offered for new assignments. Existing roster assignments keep it.`
              : `${template.name} will become available for new assignments again.`}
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
                const result = await archiveShiftTemplateAction(
                  template.id,
                  archiving,
                );
                if (result.ok) {
                  toast.success(
                    archiving ? "Shift template archived." : "Shift template restored.",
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

// Rosters ----------------------------------------------------------------------

export function CreateRosterDialog({
  companyId,
  departments,
}: {
  companyId: string;
  departments: DepartmentOption[];
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, formAction, pending] = useActionState<
    ActionResult<{ rosterId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createRosterAction(prev, formData);
    if (result.ok) {
      toast.success("Roster created — assign shifts, then publish.");
      router.push(`/attendance/rosters/${result.data.rosterId}`);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New roster
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New roster</DialogTitle>
          <DialogDescription>
            A draft roster for a period — assign shifts in the editor, then
            publish to make it live.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="ro-name">Name</Label>
            <Input
              id="ro-name"
              name="name"
              required
              placeholder="e.g. Production — August week 1–2"
            />
            <FieldErrors errors={field("name")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ro-department">Department</Label>
            <NativeSelect id="ro-department" name="department_id" defaultValue="">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
            <FieldErrors errors={field("department_id")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ro-start">Period start</Label>
              <Input id="ro-start" name="period_start" type="date" required />
              <FieldErrors errors={field("period_start")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ro-end">Period end</Label>
              <Input id="ro-end" name="period_end" type="date" required />
              <FieldErrors errors={field("period_end")} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create roster"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Swap approvals -----------------------------------------------------------------

export function SwapDecisionDialog({
  swapId,
  summary,
}: {
  swapId: string;
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    startTransition(async () => {
      const result = await decideShiftSwapAction(
        swapId,
        action,
        note.trim() || undefined,
      );
      if (result.ok) {
        toast.success(action === "approve" ? "Swap approved." : "Swap rejected.");
        setOpen(false);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Decide
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decide shift swap</DialogTitle>
          <DialogDescription>
            {summary}. Approval exchanges the assignments atomically; the
            receiving employee is checked for leave conflicts first.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`swap-note-${swapId}`}>Note</Label>
          <Input
            id={`swap-note-${swapId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Optional decision note"
          />
        </div>
        <DialogFooter>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
