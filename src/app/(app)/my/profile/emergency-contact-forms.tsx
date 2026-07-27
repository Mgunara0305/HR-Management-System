"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { EmergencyContactRow } from "@/lib/database/types";
import type { ActionResult } from "@/lib/errors";
import {
  addEmergencyContactAction,
  deleteEmergencyContactAction,
  updateEmergencyContactAction,
} from "@/domains/employees/self-actions";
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

function ContactFields({
  idPrefix,
  failure,
  defaults,
}: {
  idPrefix: string;
  failure?: Extract<ActionResult, { ok: false }>;
  defaults?: Partial<EmergencyContactRow>;
}) {
  const field = (name: string) => failure?.fieldErrors?.[name];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-full_name`}>Full name</Label>
        <Input
          id={`${idPrefix}-full_name`}
          name="full_name"
          required
          defaultValue={defaults?.full_name ?? ""}
        />
        <FieldErrors errors={field("full_name")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-relationship`}>Relationship</Label>
        <Input
          id={`${idPrefix}-relationship`}
          name="relationship"
          required
          placeholder="e.g. Spouse, Parent"
          defaultValue={defaults?.relationship ?? ""}
        />
        <FieldErrors errors={field("relationship")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-priority`}>Priority</Label>
        <Input
          id={`${idPrefix}-priority`}
          name="priority"
          type="number"
          min={1}
          max={9}
          defaultValue={defaults?.priority ?? 1}
        />
        <FieldErrors errors={field("priority")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-phone`}>Phone</Label>
        <Input
          id={`${idPrefix}-phone`}
          name="phone"
          required
          defaultValue={defaults?.phone ?? ""}
        />
        <FieldErrors errors={field("phone")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-alt_phone`}>Alternative phone</Label>
        <Input
          id={`${idPrefix}-alt_phone`}
          name="alt_phone"
          defaultValue={defaults?.alt_phone ?? ""}
        />
        <FieldErrors errors={field("alt_phone")} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-email`}>Email</Label>
        <Input
          id={`${idPrefix}-email`}
          name="email"
          type="email"
          defaultValue={defaults?.email ?? ""}
        />
        <FieldErrors errors={field("email")} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          name="is_next_of_kin"
          defaultChecked={defaults?.is_next_of_kin ?? false}
          className="size-4 accent-primary"
        />
        Next of kin
      </label>
    </div>
  );
}

export function AddEmergencyContactDialog() {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(addEmergencyContactAction, undefined);
  useCloseOnSuccess(state, setOpen, "Emergency contact added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Add contact
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add emergency contact</DialogTitle>
          <DialogDescription>
            Who should we reach in an emergency? You can maintain these
            yourself at any time.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <ContactFields idPrefix="ec-add" failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add contact"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditEmergencyContactDialog({
  contact,
}: {
  contact: EmergencyContactRow;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(updateEmergencyContactAction, undefined);
  useCloseOnSuccess(state, setOpen, "Emergency contact updated.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${contact.full_name}`}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit emergency contact</DialogTitle>
          <DialogDescription>{contact.full_name}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="contact_id" value={contact.id} />
          <FormError message={failure?.message} />
          <ContactFields
            idPrefix={`ec-${contact.id}`}
            failure={failure}
            defaults={contact}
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

export function DeleteEmergencyContactButton({
  contact,
}: {
  contact: Pick<EmergencyContactRow, "id" | "full_name">;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${contact.full_name}`}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove emergency contact?</DialogTitle>
          <DialogDescription>
            {contact.full_name} will no longer be listed as one of your
            emergency contacts.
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
                const result = await deleteEmergencyContactAction(contact.id);
                if (result.ok) {
                  toast.success("Emergency contact removed.");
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
