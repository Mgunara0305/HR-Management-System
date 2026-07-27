"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type {
  EmergencyContactRow,
  EmployeeAddressRow,
  EmployeeRow,
} from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  deleteEmployeeAddressAction,
  deleteEmergencyContactAction,
  saveEmergencyContactAction,
  saveEmployeeAddressAction,
  updateEmployeePersonalAction,
} from "@/domains/employees/profile-actions";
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

/* --------------------------- personal + contact --------------------------- */

export function EditPersonalDialog({ employee }: { employee: EmployeeRow }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    updateEmployeePersonalAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Details updated.");
  const failure = state && !state.ok ? state : undefined;
  const err = (k: string) => failure?.fieldErrors?.[k];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil className="size-4" aria-hidden />
          Edit details
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit personal & contact details</DialogTitle>
          <DialogDescription>
            Changes take effect immediately and are audited.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employee.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" name="title" defaultValue={employee.title} placeholder="Mr / Ms / Dr" />
            <Field label="First name" name="first_name" required defaultValue={employee.first_name} errors={err("first_name")} />
            <Field label="Middle names" name="middle_names" defaultValue={employee.middle_names} />
            <Field label="Surname" name="surname" required defaultValue={employee.surname} errors={err("surname")} />
            <Field label="Preferred name" name="preferred_name" defaultValue={employee.preferred_name} />
            <Field label="Previous surname" name="previous_surname" defaultValue={employee.previous_surname} />
            <div className="grid gap-1.5">
              <Label htmlFor="f-gender">Gender</Label>
              <select id="f-gender" name="gender" defaultValue={employee.gender} className={selectClass}>
                {["unspecified", "female", "male", "other"].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <Field label="Date of birth" name="date_of_birth" type="date" defaultValue={employee.date_of_birth} errors={err("date_of_birth")} />
            <Field label="Nationality" name="nationality" defaultValue={employee.nationality} />
            <div className="grid gap-1.5">
              <Label htmlFor="f-marital">Marital status</Label>
              <select id="f-marital" name="marital_status" defaultValue={employee.marital_status} className={selectClass}>
                {["unspecified", "single", "married", "divorced", "widowed", "other"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <Field label="Personal email" name="personal_email" type="email" defaultValue={employee.personal_email} errors={err("personal_email")} />
            <Field label="Work email" name="work_email" type="email" defaultValue={employee.work_email} errors={err("work_email")} />
            <Field label="Phone" name="phone" defaultValue={employee.phone} />
            <Field label="Alternative phone" name="alt_phone" defaultValue={employee.alt_phone} />
          </div>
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

/* --------------------------------- addresses ------------------------------ */

export function AddressDialog({
  employeeId,
  address,
}: {
  employeeId: string;
  address?: EmployeeAddressRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    saveEmployeeAddressAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, address ? "Address updated." : "Address added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {address ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${address.kind} address`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            Add address
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{address ? "Edit address" : "Add address"}</DialogTitle>
          <DialogDescription>
            The current address of each kind is replaced; older rows are kept.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          {address ? <input type="hidden" name="address_id" value={address.id} /> : null}
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="f-kind">Kind</Label>
              <select id="f-kind" name="kind" defaultValue={address?.kind ?? "residential"} className={selectClass}>
                <option value="residential">residential</option>
                <option value="postal">postal</option>
              </select>
            </div>
            <Field label="Country code" name="country_code" defaultValue={address?.country_code ?? "ZW"} maxLength={2} errors={failure?.fieldErrors?.country_code} />
            <div className="sm:col-span-2">
              <Field label="Line 1" name="line1" required defaultValue={address?.line1} errors={failure?.fieldErrors?.line1} />
            </div>
            <div className="sm:col-span-2">
              <Field label="Line 2" name="line2" defaultValue={address?.line2} />
            </div>
            <Field label="City" name="city" defaultValue={address?.city} />
            <Field label="Province" name="province" defaultValue={address?.province} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : address ? "Save changes" : "Add address"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteAddressButton({
  addressId,
  employeeId,
  label,
}: {
  addressId: string;
  employeeId: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Remove ${label}`}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove this address?</DialogTitle>
          <DialogDescription>The {label} will be removed from the profile.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteEmployeeAddressAction(addressId, employeeId);
                if (r.ok) { toast.success("Address removed."); setOpen(false); }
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

/* ---------------------------- emergency contacts --------------------------- */

export function EmergencyContactDialog({
  employeeId,
  contact,
}: {
  employeeId: string;
  contact?: EmergencyContactRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    saveEmergencyContactAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, contact ? "Contact updated." : "Contact added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {contact ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${contact.full_name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            Add contact
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{contact ? "Edit emergency contact" : "Add emergency contact"}</DialogTitle>
          <DialogDescription>
            Contacts are ordered by priority when someone must be reached.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          {contact ? <input type="hidden" name="contact_id" value={contact.id} /> : null}
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="full_name" required defaultValue={contact?.full_name} errors={failure?.fieldErrors?.full_name} />
            <Field label="Relationship" name="relationship" required defaultValue={contact?.relationship} errors={failure?.fieldErrors?.relationship} />
            <Field label="Phone" name="phone" required defaultValue={contact?.phone} errors={failure?.fieldErrors?.phone} />
            <Field label="Alternative phone" name="alt_phone" defaultValue={contact?.alt_phone} />
            <Field label="Email" name="email" type="email" defaultValue={contact?.email} errors={failure?.fieldErrors?.email} />
            <div className="grid gap-1.5">
              <Label htmlFor="f-priority">Priority</Label>
              <select id="f-priority" name="priority" defaultValue={String(contact?.priority ?? 1)} className={selectClass}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                name="is_next_of_kin"
                defaultChecked={contact?.is_next_of_kin ?? false}
                className="size-4 accent-primary"
              />
              Next of kin
            </label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : contact ? "Save changes" : "Add contact"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteContactButton({
  contactId,
  employeeId,
  name,
}: {
  contactId: string;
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
          <DialogDescription>
            The emergency contact will be removed from the profile.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteEmergencyContactAction(contactId, employeeId);
                if (r.ok) { toast.success("Contact removed."); setOpen(false); }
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
