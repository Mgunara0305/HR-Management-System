"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { JobFamilyRow, JobGradeRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  archiveJobFamilyAction,
  archiveJobGradeAction,
  createJobFamilyAction,
  createJobGradeAction,
  updateJobFamilyAction,
  updateJobGradeAction,
} from "@/domains/organisation/grade-actions";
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

/** Shared archive/restore confirmation used by grades and families. */
function ArchiveToggleButton({
  name,
  isArchived,
  entityLabel,
  onConfirm,
}: {
  name: string;
  isArchived: boolean;
  entityLabel: string;
  onConfirm: (archive: boolean) => Promise<ActionResult>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !isArchived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${name}`}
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
            {archiving ? `Archive ${entityLabel}?` : `Restore ${entityLabel}?`}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${name} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${name} will become active again.`}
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
                const result = await onConfirm(archiving);
                if (result.ok) {
                  toast.success(
                    archiving
                      ? `${entityLabel[0].toUpperCase()}${entityLabel.slice(1)} archived.`
                      : `${entityLabel[0].toUpperCase()}${entityLabel.slice(1)} restored.`,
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

// Job grades -------------------------------------------------------------------

function GradeFields({
  failure,
  defaults,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<JobGradeRow>;
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="grade-name">Name</Label>
        <Input
          id="grade-name"
          name="name"
          required
          defaultValue={defaults?.name ?? ""}
        />
        <FieldErrors errors={field("name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-code">Code</Label>
        <Input
          id="grade-code"
          name="code"
          required
          placeholder="e.g. G1"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-level">Level rank</Label>
        <Input
          id="grade-level"
          name="level_rank"
          type="number"
          required
          min={0}
          step={1}
          defaultValue={defaults?.level_rank ?? 0}
        />
        <FieldErrors errors={field("level_rank")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-currency">Currency</Label>
        <Input
          id="grade-currency"
          name="currency_code"
          required
          maxLength={3}
          defaultValue={defaults?.currency_code ?? "USD"}
        />
        <FieldErrors errors={field("currency_code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-min">Minimum salary (band)</Label>
        <Input
          id="grade-min"
          name="min_salary"
          type="number"
          min={0}
          step="0.01"
          defaultValue={defaults?.min_salary ?? ""}
        />
        <FieldErrors errors={field("min_salary")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-max">Maximum salary (band)</Label>
        <Input
          id="grade-max"
          name="max_salary"
          type="number"
          min={0}
          step="0.01"
          defaultValue={defaults?.max_salary ?? ""}
        />
        <FieldErrors errors={field("max_salary")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-notice">Notice period (days)</Label>
        <Input
          id="grade-notice"
          name="notice_period_days"
          type="number"
          min={0}
          step={1}
          defaultValue={defaults?.notice_period_days ?? ""}
        />
        <FieldErrors errors={field("notice_period_days")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="grade-leave">Annual leave override (days)</Label>
        <Input
          id="grade-leave"
          name="annual_leave_days_override"
          type="number"
          min={0}
          step="0.5"
          defaultValue={defaults?.annual_leave_days_override ?? ""}
        />
        <FieldErrors errors={field("annual_leave_days_override")} />
      </div>
    </div>
  );
}

export function CreateJobGradeDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createJobGradeAction, undefined);
  useCloseOnSuccess(state, setOpen, "Job grade created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New grade
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New job grade</DialogTitle>
          <DialogDescription>
            Grades rank positions and carry salary bands and policy overrides.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <GradeFields failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create grade"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditJobGradeDialog({ grade }: { grade: JobGradeRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateJobGradeAction, undefined);
  useCloseOnSuccess(state, setOpen, "Job grade updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${grade.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit job grade</DialogTitle>
          <DialogDescription>{grade.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={grade.id} />
          <FormError message={failure?.message} />
          <GradeFields failure={failure} defaults={grade} />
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

export function ArchiveJobGradeButton({
  grade,
}: {
  grade: Pick<JobGradeRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveToggleButton
      name={grade.name}
      isArchived={grade.is_archived}
      entityLabel="job grade"
      onConfirm={(archive) => archiveJobGradeAction(grade.id, archive)}
    />
  );
}

// Job families -------------------------------------------------------------------

function FamilyFields({
  failure,
  defaults,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<JobFamilyRow>;
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="family-name">Name</Label>
          <Input
            id="family-name"
            name="name"
            required
            defaultValue={defaults?.name ?? ""}
          />
          <FieldErrors errors={field("name")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="family-code">Code</Label>
          <Input
            id="family-code"
            name="code"
            required
            placeholder="e.g. ENG"
            defaultValue={defaults?.code ?? ""}
          />
          <FieldErrors errors={field("code")} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="family-description">Description</Label>
        <Textarea
          id="family-description"
          name="description"
          defaultValue={defaults?.description ?? ""}
        />
        <FieldErrors errors={field("description")} />
      </div>
    </div>
  );
}

export function CreateJobFamilyDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createJobFamilyAction, undefined);
  useCloseOnSuccess(state, setOpen, "Job family created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New job family
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New job family</DialogTitle>
          <DialogDescription>
            Group related positions such as Engineering or Finance.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <FamilyFields failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create job family"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditJobFamilyDialog({ family }: { family: JobFamilyRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateJobFamilyAction, undefined);
  useCloseOnSuccess(state, setOpen, "Job family updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${family.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit job family</DialogTitle>
          <DialogDescription>{family.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={family.id} />
          <FormError message={failure?.message} />
          <FamilyFields failure={failure} defaults={family} />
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

export function ArchiveJobFamilyButton({
  family,
}: {
  family: Pick<JobFamilyRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveToggleButton
      name={family.name}
      isArchived={family.is_archived}
      entityLabel="job family"
      onConfirm={(archive) => archiveJobFamilyAction(family.id, archive)}
    />
  );
}
