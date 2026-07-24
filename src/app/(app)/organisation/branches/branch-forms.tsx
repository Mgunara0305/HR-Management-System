"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { BranchRow, LocationRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  archiveBranchAction,
  archiveLocationAction,
  createBranchAction,
  createLocationAction,
  updateBranchAction,
  updateLocationAction,
} from "@/domains/organisation/branch-actions";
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

const LOCATION_KINDS: { value: LocationRow["kind"]; label: string }[] = [
  { value: "office", label: "Office" },
  { value: "worksite", label: "Worksite" },
  { value: "warehouse", label: "Warehouse" },
  { value: "retail", label: "Retail" },
  { value: "remote", label: "Remote" },
  { value: "other", label: "Other" },
];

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

// Locations ------------------------------------------------------------------

function LocationFields({
  failure,
  defaults,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<LocationRow>;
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
          placeholder="e.g. HQ"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="kind">Kind</Label>
        <NativeSelect
          id="kind"
          name="kind"
          required
          defaultValue={defaults?.kind ?? "office"}
        >
          {LOCATION_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("kind")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="city">City</Label>
        <Input id="city" name="city" defaultValue={defaults?.city ?? ""} />
        <FieldErrors errors={field("city")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="address">Address</Label>
        <Input id="address" name="address" defaultValue={defaults?.address ?? ""} />
        <FieldErrors errors={field("address")} />
      </div>
    </div>
  );
}

export function CreateLocationDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createLocationAction, undefined);
  useCloseOnSuccess(state, setOpen, "Location created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New location
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New location</DialogTitle>
          <DialogDescription>
            A physical place of work: office, worksite, warehouse, or similar.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <LocationFields failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create location"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditLocationDialog({ location }: { location: LocationRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateLocationAction, undefined);
  useCloseOnSuccess(state, setOpen, "Location updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${location.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit location</DialogTitle>
          <DialogDescription>{location.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={location.id} />
          <FormError message={failure?.message} />
          <LocationFields failure={failure} defaults={location} />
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

export function ArchiveLocationButton({
  location,
}: {
  location: Pick<LocationRow, "id" | "name" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !location.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${location.name}`}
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
            {archiving ? "Archive location?" : "Restore location?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${location.name} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${location.name} will become active again.`}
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
                const result = await archiveLocationAction(location.id, archiving);
                if (result.ok) {
                  toast.success(
                    archiving ? "Location archived." : "Location restored.",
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

// Branches ---------------------------------------------------------------------

function BranchFields({
  failure,
  defaults,
  locationOptions,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<BranchRow>;
  locationOptions: SelectOption[];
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
          placeholder="e.g. HRE01"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="location_id">Location</Label>
        <NativeSelect
          id="location_id"
          name="location_id"
          defaultValue={defaults?.location_id ?? ""}
        >
          <option value="">No location</option>
          {locationOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
        <FieldErrors errors={field("location_id")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="phone">Phone</Label>
        <Input id="phone" name="phone" defaultValue={defaults?.phone ?? ""} />
        <FieldErrors errors={field("phone")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={defaults?.email ?? ""}
        />
        <FieldErrors errors={field("email")} />
      </div>
    </div>
  );
}

export function CreateBranchDialog({
  companyId,
  locationOptions,
}: {
  companyId: string;
  locationOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createBranchAction, undefined);
  useCloseOnSuccess(state, setOpen, "Branch created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New branch
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New branch</DialogTitle>
          <DialogDescription>
            An operating branch of the active company, optionally tied to a
            physical location.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <BranchFields failure={failure} locationOptions={locationOptions} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create branch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditBranchDialog({
  branch,
  locationOptions,
}: {
  branch: BranchRow;
  locationOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateBranchAction, undefined);
  useCloseOnSuccess(state, setOpen, "Branch updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${branch.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit branch</DialogTitle>
          <DialogDescription>{branch.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={branch.id} />
          <FormError message={failure?.message} />
          <BranchFields
            failure={failure}
            defaults={branch}
            locationOptions={locationOptions}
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

export function ArchiveBranchButton({
  branch,
}: {
  branch: Pick<BranchRow, "id" | "name" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !branch.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${branch.name}`}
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
            {archiving ? "Archive branch?" : "Restore branch?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${branch.name} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${branch.name} will become active again.`}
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
                const result = await archiveBranchAction(branch.id, archiving);
                if (result.ok) {
                  toast.success(
                    archiving ? "Branch archived." : "Branch restored.",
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
