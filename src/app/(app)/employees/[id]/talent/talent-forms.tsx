"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  addEmployeeLanguageAction,
  addEmployeeSkillAction,
  addMembershipAction,
  addQualificationAction,
  addWorkExperienceAction,
  deleteTalentRowAction,
  type TalentTable,
} from "@/domains/employees/talent-actions";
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

/* ------------------------------ add dialogs ------------------------------- */

export function AddQualificationDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addQualificationAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Qualification added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add qualification</DialogTitle>
          <DialogDescription>Degrees, diplomas, certificates, and licences.</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="q-type">Type</Label>
              <select id="q-type" name="qualification_type" className={selectClass} defaultValue="certificate">
                {["degree", "diploma", "certificate", "professional", "school", "licence", "other"].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <Field label="Name" name="name" required errors={failure?.fieldErrors?.name} />
            <Field label="Institution" name="institution" />
            <Field label="Year obtained" name="year_obtained" type="number" errors={failure?.fieldErrors?.year_obtained} />
            <Field label="Grade" name="grade" />
            <Field label="Expiry date" name="expiry_date" type="date" errors={failure?.fieldErrors?.expiry_date} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add qualification"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddSkillDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addEmployeeSkillAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Skill added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add skill</DialogTitle>
          <DialogDescription>
            Skills are shared across the group — existing names are reused.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Skill" name="skill_name" required errors={failure?.fieldErrors?.skill_name} />
            <div className="grid gap-1.5">
              <Label htmlFor="s-prof">Proficiency (1–5)</Label>
              <select id="s-prof" name="proficiency" className={selectClass} defaultValue="3">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <Field label="Years experience" name="years_experience" type="number" errors={failure?.fieldErrors?.years_experience} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add skill"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddLanguageDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addEmployeeLanguageAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Language added.");
  const failure = state && !state.ok ? state : undefined;
  const levels = ["basic", "conversational", "fluent", "native"];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add language</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Language" name="language" required errors={failure?.fieldErrors?.language} />
            <div className="grid gap-1.5">
              <Label htmlFor="l-spoken">Spoken</Label>
              <select id="l-spoken" name="spoken_level" className={selectClass} defaultValue="fluent">
                {levels.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="l-written">Written</Label>
              <select id="l-written" name="written_level" className={selectClass} defaultValue="fluent">
                {levels.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add language"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddMembershipDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addMembershipAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Membership added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add professional membership</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Professional body" name="professional_body" required errors={failure?.fieldErrors?.professional_body} />
            <Field label="Membership number" name="membership_number" />
            <Field label="Member since (year)" name="member_since_year" type="number" errors={failure?.fieldErrors?.member_since_year} />
            <Field label="Expiry date" name="expiry_date" type="date" errors={failure?.fieldErrors?.expiry_date} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add membership"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddExperienceDialog({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    addWorkExperienceAction,
    undefined,
  );
  useCloseOnSuccess(state, setOpen, "Work experience added.");
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add work experience</DialogTitle>
          <DialogDescription>Previous employment before joining the group.</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Employer" name="employer" required errors={failure?.fieldErrors?.employer} />
            <Field label="Job title" name="job_title" required errors={failure?.fieldErrors?.job_title} />
            <Field label="Start date" name="start_date" type="date" errors={failure?.fieldErrors?.start_date} />
            <Field label="End date" name="end_date" type="date" errors={failure?.fieldErrors?.end_date} />
            <Field label="Reference name" name="reference_name" />
            <Field label="Reference phone" name="reference_phone" />
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="f-responsibilities">Responsibilities</Label>
              <Textarea id="f-responsibilities" name="responsibilities" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add experience"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------------- delete --------------------------------- */

export function DeleteTalentButton({
  table,
  rowId,
  employeeId,
  label,
}: {
  table: TalentTable;
  rowId: string;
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
          <DialogTitle>Remove {label}?</DialogTitle>
          <DialogDescription>This entry will be removed from the profile.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteTalentRowAction(table, rowId, employeeId);
                if (r.ok) { toast.success("Entry removed."); setOpen(false); }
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
