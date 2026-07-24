"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus, Users } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import type { PositionRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  archivePositionAction,
  createPositionAction,
  setHeadcountAction,
  updatePositionAction,
} from "@/domains/organisation/position-actions";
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

export interface SelectOption {
  id: string;
  label: string;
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

/** Native select styled to match the shadcn Input; reliable in server-action forms. */
function SelectInput({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 [&>option]:bg-background [&>option]:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

function todayISO(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function PositionFields({
  failure,
  defaults,
  departments,
  families,
  grades,
  reportsToOptions,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<PositionRow>;
  departments: SelectOption[];
  families: SelectOption[];
  grades: SelectOption[];
  reportsToOptions: SelectOption[];
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="position-title">Title</Label>
        <Input
          id="position-title"
          name="title"
          required
          defaultValue={defaults?.title ?? ""}
        />
        <FieldErrors errors={field("title")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="position-code">Code</Label>
        <Input
          id="position-code"
          name="code"
          required
          placeholder="e.g. POS-001"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="position-department">Department</Label>
        <SelectInput
          id="position-department"
          name="department_id"
          defaultValue={defaults?.department_id ?? ""}
        >
          <option value="">None</option>
          {departments.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectInput>
        <FieldErrors errors={field("department_id")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="position-family">Job family</Label>
        <SelectInput
          id="position-family"
          name="job_family_id"
          defaultValue={defaults?.job_family_id ?? ""}
        >
          <option value="">None</option>
          {families.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectInput>
        <FieldErrors errors={field("job_family_id")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="position-grade">Job grade</Label>
        <SelectInput
          id="position-grade"
          name="job_grade_id"
          defaultValue={defaults?.job_grade_id ?? ""}
        >
          <option value="">None</option>
          {grades.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectInput>
        <FieldErrors errors={field("job_grade_id")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="position-reports-to">Reports to</Label>
        <SelectInput
          id="position-reports-to"
          name="reports_to_position_id"
          defaultValue={defaults?.reports_to_position_id ?? ""}
        >
          <option value="">None</option>
          {reportsToOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectInput>
        <FieldErrors errors={field("reports_to_position_id")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="position-description">Description</Label>
        <Textarea
          id="position-description"
          name="description"
          defaultValue={defaults?.description ?? ""}
        />
        <FieldErrors errors={field("description")} />
      </div>
    </div>
  );
}

export function CreatePositionDialog({
  companyId,
  departments,
  families,
  grades,
  positions,
}: {
  companyId: string;
  departments: SelectOption[];
  families: SelectOption[];
  grades: SelectOption[];
  positions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createPositionAction, undefined);
  useCloseOnSuccess(state, setOpen, "Position created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New position
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New position</DialogTitle>
          <DialogDescription>
            Define an established post in the organisation structure.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <PositionFields
            failure={failure}
            departments={departments}
            families={families}
            grades={grades}
            reportsToOptions={positions}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create position"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditPositionDialog({
  position,
  departments,
  families,
  grades,
  positions,
}: {
  position: PositionRow;
  departments: SelectOption[];
  families: SelectOption[];
  grades: SelectOption[];
  positions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updatePositionAction, undefined);
  useCloseOnSuccess(state, setOpen, "Position updated.");
  const failure = state && !state.ok ? state : undefined;
  const reportsToOptions = positions.filter(
    (option) => option.id !== position.id,
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${position.title}`}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit position</DialogTitle>
          <DialogDescription>{position.title}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={position.id} />
          <FormError message={failure?.message} />
          <PositionFields
            failure={failure}
            defaults={position}
            departments={departments}
            families={families}
            grades={grades}
            reportsToOptions={reportsToOptions}
          />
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

export function SetHeadcountDialog({
  position,
  latest,
}: {
  position: Pick<PositionRow, "id" | "code" | "title">;
  latest: { approved_count: number; planned_count: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(setHeadcountAction, undefined);
  useCloseOnSuccess(state, setOpen, "Headcount recorded.");
  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Set headcount for ${position.title}`}
        >
          <Users className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set headcount</DialogTitle>
          <DialogDescription>
            {position.title} ({position.code}). A new effective-dated entry is
            recorded; earlier entries are kept as history.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="position_id" value={position.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="headcount-effective">Effective from</Label>
            <Input
              id="headcount-effective"
              name="effective_from"
              type="date"
              required
              defaultValue={todayISO()}
            />
            <FieldErrors errors={field("effective_from")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="headcount-approved">Approved count</Label>
              <Input
                id="headcount-approved"
                name="approved_count"
                type="number"
                required
                min={0}
                step={1}
                defaultValue={latest?.approved_count ?? 1}
              />
              <FieldErrors errors={field("approved_count")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="headcount-planned">Planned count</Label>
              <Input
                id="headcount-planned"
                name="planned_count"
                type="number"
                required
                min={0}
                step={1}
                defaultValue={latest?.planned_count ?? 0}
              />
              <FieldErrors errors={field("planned_count")} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="headcount-note">Note</Label>
            <Textarea id="headcount-note" name="note" />
            <FieldErrors errors={field("note")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record headcount"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ArchivePositionButton({
  position,
}: {
  position: Pick<PositionRow, "id" | "title" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !position.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${position.title}`}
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
            {archiving ? "Archive position?" : "Restore position?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${position.title} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${position.title} will become active again.`}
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
                const result = await archivePositionAction(
                  position.id,
                  archiving,
                );
                if (result.ok) {
                  toast.success(
                    archiving ? "Position archived." : "Position restored.",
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
