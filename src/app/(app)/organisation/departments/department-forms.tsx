"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type {
  CostCentreRow,
  DepartmentRow,
  DivisionRow,
  TeamRow,
} from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  archiveCostCentreAction,
  archiveDepartmentAction,
  archiveDivisionAction,
  archiveTeamAction,
  createCostCentreAction,
  createDepartmentAction,
  createDivisionAction,
  createTeamAction,
  updateCostCentreAction,
  updateDepartmentAction,
  updateDivisionAction,
  updateTeamAction,
} from "@/domains/organisation/department-actions";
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

export interface SelectOption {
  id: string;
  name: string;
}

/**
 * Native <select> styled to match the shadcn Input. The Radix-based shadcn
 * Select cannot represent an optional empty value (SelectItem forbids
 * value=""), so plain selects keep form submission simple and reliable.
 */
function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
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

// Shared building blocks -------------------------------------------------------

function CodeNameFields({
  failure,
  defaults,
  codePlaceholder,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: { code?: string; name?: string };
  codePlaceholder: string;
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required defaultValue={defaults?.name ?? ""} />
        <FieldErrors errors={field("name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="code">Code</Label>
        <Input
          id="code"
          name="code"
          required
          placeholder={codePlaceholder}
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
    </div>
  );
}

function ArchiveEntityButton({
  id,
  name,
  isArchived,
  entityLabel,
  action,
}: {
  id: string;
  name: string;
  isArchived: boolean;
  entityLabel: string;
  action: (id: string, archive: boolean) => Promise<ActionResult>;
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
                const result = await action(id, archiving);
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

// Departments --------------------------------------------------------------------

function DepartmentFields({
  failure,
  defaults,
  branchOptions,
  divisionOptions,
  parentOptions,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<DepartmentRow>;
  branchOptions: SelectOption[];
  divisionOptions: SelectOption[];
  parentOptions: SelectOption[];
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required defaultValue={defaults?.name ?? ""} />
        <FieldErrors errors={field("name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="code">Code</Label>
        <Input
          id="code"
          name="code"
          required
          placeholder="e.g. FIN"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="branch_id">Branch</Label>
        <NativeSelect
          id="branch_id"
          name="branch_id"
          defaultValue={defaults?.branch_id ?? ""}
        >
          <option value="">No branch</option>
          {branchOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("branch_id")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="division_id">Division</Label>
        <NativeSelect
          id="division_id"
          name="division_id"
          defaultValue={defaults?.division_id ?? ""}
        >
          <option value="">No division</option>
          {divisionOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("division_id")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="parent_department_id">Parent department</Label>
        <NativeSelect
          id="parent_department_id"
          name="parent_department_id"
          defaultValue={defaults?.parent_department_id ?? ""}
        >
          <option value="">No parent</option>
          {parentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("parent_department_id")} />
      </div>
    </div>
  );
}

export function CreateDepartmentDialog({
  companyId,
  branchOptions,
  divisionOptions,
  parentOptions,
}: {
  companyId: string;
  branchOptions: SelectOption[];
  divisionOptions: SelectOption[];
  parentOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createDepartmentAction, undefined);
  useCloseOnSuccess(state, setOpen, "Department created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New department
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New department</DialogTitle>
          <DialogDescription>
            A functional unit of the active company, optionally placed under a
            branch, division, or parent department.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <DepartmentFields
            failure={failure}
            branchOptions={branchOptions}
            divisionOptions={divisionOptions}
            parentOptions={parentOptions}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create department"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditDepartmentDialog({
  department,
  branchOptions,
  divisionOptions,
  parentOptions,
}: {
  department: DepartmentRow;
  branchOptions: SelectOption[];
  divisionOptions: SelectOption[];
  parentOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateDepartmentAction, undefined);
  useCloseOnSuccess(state, setOpen, "Department updated.");
  const failure = state && !state.ok ? state : undefined;
  const selectableParents = parentOptions.filter((o) => o.id !== department.id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${department.name}`}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit department</DialogTitle>
          <DialogDescription>{department.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={department.id} />
          <FormError message={failure?.message} />
          <DepartmentFields
            failure={failure}
            defaults={department}
            branchOptions={branchOptions}
            divisionOptions={divisionOptions}
            parentOptions={selectableParents}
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

export function ArchiveDepartmentButton({
  department,
}: {
  department: Pick<DepartmentRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveEntityButton
      id={department.id}
      name={department.name}
      isArchived={department.is_archived}
      entityLabel="department"
      action={archiveDepartmentAction}
    />
  );
}

// Divisions ------------------------------------------------------------------------

export function CreateDivisionDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createDivisionAction, undefined);
  useCloseOnSuccess(state, setOpen, "Division created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New division
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New division</DialogTitle>
          <DialogDescription>
            A top-level grouping of departments within the active company.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <CodeNameFields failure={failure} codePlaceholder="e.g. OPS" />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create division"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditDivisionDialog({ division }: { division: DivisionRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateDivisionAction, undefined);
  useCloseOnSuccess(state, setOpen, "Division updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${division.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit division</DialogTitle>
          <DialogDescription>{division.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={division.id} />
          <FormError message={failure?.message} />
          <CodeNameFields
            failure={failure}
            defaults={division}
            codePlaceholder="e.g. OPS"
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

export function ArchiveDivisionButton({
  division,
}: {
  division: Pick<DivisionRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveEntityButton
      id={division.id}
      name={division.name}
      isArchived={division.is_archived}
      entityLabel="division"
      action={archiveDivisionAction}
    />
  );
}

// Teams ---------------------------------------------------------------------------

function TeamFields({
  failure,
  defaults,
  departmentOptions,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<TeamRow>;
  departmentOptions: SelectOption[];
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required defaultValue={defaults?.name ?? ""} />
        <FieldErrors errors={field("name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="code">Code</Label>
        <Input
          id="code"
          name="code"
          required
          placeholder="e.g. PAY"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="department_id">Department</Label>
        <NativeSelect
          id="department_id"
          name="department_id"
          required
          defaultValue={defaults?.department_id ?? ""}
        >
          <option value="" disabled>
            Select a department
          </option>
          {departmentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("department_id")} />
      </div>
    </div>
  );
}

export function CreateTeamDialog({
  companyId,
  departmentOptions,
}: {
  companyId: string;
  departmentOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createTeamAction, undefined);
  useCloseOnSuccess(state, setOpen, "Team created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New team
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
          <DialogDescription>
            A working team inside one of the company&apos;s departments.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <TeamFields failure={failure} departmentOptions={departmentOptions} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditTeamDialog({
  team,
  departmentOptions,
}: {
  team: TeamRow;
  departmentOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateTeamAction, undefined);
  useCloseOnSuccess(state, setOpen, "Team updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${team.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit team</DialogTitle>
          <DialogDescription>{team.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={team.id} />
          <FormError message={failure?.message} />
          <TeamFields
            failure={failure}
            defaults={team}
            departmentOptions={departmentOptions}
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

export function ArchiveTeamButton({
  team,
}: {
  team: Pick<TeamRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveEntityButton
      id={team.id}
      name={team.name}
      isArchived={team.is_archived}
      entityLabel="team"
      action={archiveTeamAction}
    />
  );
}

// Cost centres ---------------------------------------------------------------------

export function CreateCostCentreDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createCostCentreAction, undefined);
  useCloseOnSuccess(state, setOpen, "Cost centre created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New cost centre
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New cost centre</DialogTitle>
          <DialogDescription>
            A cost allocation bucket used by payroll and reporting.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <CodeNameFields failure={failure} codePlaceholder="e.g. CC100" />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create cost centre"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditCostCentreDialog({
  costCentre,
}: {
  costCentre: CostCentreRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateCostCentreAction, undefined);
  useCloseOnSuccess(state, setOpen, "Cost centre updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${costCentre.name}`}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit cost centre</DialogTitle>
          <DialogDescription>{costCentre.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={costCentre.id} />
          <FormError message={failure?.message} />
          <CodeNameFields
            failure={failure}
            defaults={costCentre}
            codePlaceholder="e.g. CC100"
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

export function ArchiveCostCentreButton({
  costCentre,
}: {
  costCentre: Pick<CostCentreRow, "id" | "name" | "is_archived">;
}) {
  return (
    <ArchiveEntityButton
      id={costCentre.id}
      name={costCentre.name}
      isArchived={costCentre.is_archived}
      entityLabel="cost centre"
      action={archiveCostCentreAction}
    />
  );
}
