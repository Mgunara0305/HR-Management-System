"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { BeneficiaryRow, DependantRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  deleteBeneficiaryAction,
  deleteDependantAction,
  saveBeneficiaryAction,
  saveDependantAction,
} from "@/domains/employees/family-actions";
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

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

function Field({
  label, name, defaultValue, type = "text", required, errors, ...rest
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  type?: string;
  required?: boolean;
  errors?: string[];
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`f-${name}`}>{label}</Label>
      <Input
        id={`f-${name}`}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue ?? ""}
        aria-invalid={Boolean(errors?.length)}
        {...rest}
      />
      <FieldErrors errors={errors} />
    </div>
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

/* -------------------------------- dependants ------------------------------ */

export function DependantDialog({
  employeeId,
  dependant,
}: {
  employeeId: string;
  dependant?: DependantRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    saveDependantAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, dependant ? "Dependant updated." : "Dependant added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {dependant ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${dependant.full_name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            Add dependant
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{dependant ? "Edit dependant" : "Add dependant"}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          {dependant ? <input type="hidden" name="dependant_id" value={dependant.id} /> : null}
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="full_name" required defaultValue={dependant?.full_name} errors={failure?.fieldErrors?.full_name} />
            <div className="grid gap-1.5">
              <Label htmlFor="d-rel">Relationship</Label>
              <select id="d-rel" name="relationship" className={selectClass} defaultValue={dependant?.relationship ?? "child"}>
                {["spouse", "child", "parent", "sibling", "other"].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <Field label="Date of birth" name="date_of_birth" type="date" defaultValue={dependant?.date_of_birth} errors={failure?.fieldErrors?.date_of_birth} />
            <div className="grid gap-1.5">
              <Label htmlFor="d-gender">Gender</Label>
              <select id="d-gender" name="gender" className={selectClass} defaultValue={dependant?.gender ?? "unspecified"}>
                {["unspecified", "female", "male", "other"].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Field label="Note" name="note" defaultValue={dependant?.note} />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                name="is_medical_aid_dependant"
                defaultChecked={dependant?.is_medical_aid_dependant ?? false}
                className="size-4 accent-primary"
              />
              Medical aid dependant
            </label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : dependant ? "Save changes" : "Add dependant"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDependantButton({
  dependantId,
  employeeId,
  name,
}: {
  dependantId: string;
  employeeId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Remove ${name}`}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>The dependant will be removed from the profile.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteDependantAction(dependantId, employeeId);
                if (r.ok) { toast.success("Dependant removed."); setOpen(false); }
                else toast.error(r.message);
              })
            }
          >
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------- beneficiaries ----------------------------- */

export function BeneficiaryDialog({
  employeeId,
  beneficiary,
}: {
  employeeId: string;
  beneficiary?: BeneficiaryRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    saveBeneficiaryAction,
    undefined,
  );
  useCloseOnSuccess(
    state,
    setOpen,
    beneficiary ? "Beneficiary updated." : "Beneficiary added.",
  );
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {beneficiary ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${beneficiary.full_name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            Add beneficiary
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{beneficiary ? "Edit beneficiary" : "Add beneficiary"}</DialogTitle>
          <DialogDescription>
            Percentages across all beneficiaries should total 100%.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          {beneficiary ? (
            <input type="hidden" name="beneficiary_id" value={beneficiary.id} />
          ) : null}
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="full_name" required defaultValue={beneficiary?.full_name} errors={failure?.fieldErrors?.full_name} />
            <Field label="Relationship" name="relationship" required defaultValue={beneficiary?.relationship} errors={failure?.fieldErrors?.relationship} />
            <Field label="Date of birth" name="date_of_birth" type="date" defaultValue={beneficiary?.date_of_birth} errors={failure?.fieldErrors?.date_of_birth} />
            <Field label="Phone" name="phone" defaultValue={beneficiary?.phone} />
            <Field
              label="Percentage"
              name="percentage"
              type="number"
              defaultValue={beneficiary?.percentage != null ? String(beneficiary.percentage) : ""}
              errors={failure?.fieldErrors?.percentage}
            />
            <Field label="Benefit type" name="benefit_type" defaultValue={beneficiary?.benefit_type ?? "all"} errors={failure?.fieldErrors?.benefit_type} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : beneficiary ? "Save changes" : "Add beneficiary"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteBeneficiaryButton({
  beneficiaryId,
  employeeId,
  name,
}: {
  beneficiaryId: string;
  employeeId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Remove ${name}`}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>The beneficiary will be removed from the profile.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteBeneficiaryAction(beneficiaryId, employeeId);
                if (r.ok) { toast.success("Beneficiary removed."); setOpen(false); }
                else toast.error(r.message);
              })
            }
          >
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
