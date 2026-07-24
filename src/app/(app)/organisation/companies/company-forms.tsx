"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { CompanyRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  archiveCompanyAction,
  createCompanyAction,
  createOrganisationAction,
  updateCompanyAction,
} from "@/domains/organisation/company-actions";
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

function CompanyFields({
  failure,
  defaults,
}: {
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<CompanyRow>;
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
          placeholder="e.g. ACME"
          defaultValue={defaults?.code ?? ""}
        />
        <FieldErrors errors={field("code")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="legal_name">Legal name</Label>
        <Input
          id="legal_name"
          name="legal_name"
          defaultValue={defaults?.legal_name ?? ""}
        />
        <FieldErrors errors={field("legal_name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="registration_number">Registration number</Label>
        <Input
          id="registration_number"
          name="registration_number"
          defaultValue={defaults?.registration_number ?? ""}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="tax_number">Tax number</Label>
        <Input
          id="tax_number"
          name="tax_number"
          defaultValue={defaults?.tax_number ?? ""}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="nssa_number">NSSA number</Label>
        <Input
          id="nssa_number"
          name="nssa_number"
          defaultValue={defaults?.nssa_number ?? ""}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="default_currency_code">Currency</Label>
        <Input
          id="default_currency_code"
          name="default_currency_code"
          required
          maxLength={3}
          defaultValue={defaults?.default_currency_code ?? "USD"}
        />
        <FieldErrors errors={field("default_currency_code")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="timezone">Timezone</Label>
        <Input
          id="timezone"
          name="timezone"
          required
          defaultValue={defaults?.timezone ?? "Africa/Harare"}
        />
        <FieldErrors errors={field("timezone")} />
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
      <div className="grid gap-2">
        <Label htmlFor="phone">Phone</Label>
        <Input id="phone" name="phone" defaultValue={defaults?.phone ?? ""} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="address">Address</Label>
        <Input id="address" name="address" defaultValue={defaults?.address ?? ""} />
      </div>
    </div>
  );
}

export function CreateOrganisationDialog() {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createOrganisationAction, undefined);
  useCloseOnSuccess(state, setOpen, "Organisation created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          Create group organisation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create the group organisation</DialogTitle>
          <DialogDescription>
            The holding entity that owns all companies in the group.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="org-name">Name</Label>
            <Input id="org-name" name="name" required />
            <FieldErrors errors={failure?.fieldErrors?.name} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="org-legal">Legal name</Label>
            <Input id="org-legal" name="legal_name" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="org-reg">Registration number</Label>
            <Input id="org-reg" name="registration_number" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="org-tax">Tax number</Label>
            <Input id="org-tax" name="tax_number" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create organisation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateCompanyDialog({
  organisationId,
}: {
  organisationId: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(createCompanyAction, undefined);
  useCloseOnSuccess(state, setOpen, "Company created.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New company
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New company</DialogTitle>
          <DialogDescription>
            Add a subsidiary or operating company to the group.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="organisation_id" value={organisationId} />
          <FormError message={failure?.message} />
          <CompanyFields failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create company"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditCompanyDialog({ company }: { company: CompanyRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateCompanyAction, undefined);
  useCloseOnSuccess(state, setOpen, "Company updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${company.name}`}>
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit company</DialogTitle>
          <DialogDescription>{company.name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="id" value={company.id} />
          <FormError message={failure?.message} />
          <CompanyFields failure={failure} defaults={company} />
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

export function ArchiveCompanyButton({
  company,
}: {
  company: Pick<CompanyRow, "id" | "name" | "is_archived">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const archiving = !company.is_archived;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${archiving ? "Archive" : "Restore"} ${company.name}`}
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
            {archiving ? "Archive company?" : "Restore company?"}
          </DialogTitle>
          <DialogDescription>
            {archiving
              ? `${company.name} will be hidden from active lists. Historical records are preserved and it can be restored later.`
              : `${company.name} will become active again.`}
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
                const result = await archiveCompanyAction(company.id, archiving);
                if (result.ok) {
                  toast.success(archiving ? "Company archived." : "Company restored.");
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
