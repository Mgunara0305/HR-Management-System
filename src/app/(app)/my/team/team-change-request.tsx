"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { submitChangeRequestAction } from "@/domains/employees/change-actions";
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

const SELECT_CLASS =
  "border-input h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs";

/** Request types a manager may raise for a direct report. */
const REQUEST_TYPES = [
  { value: "personal_correction", label: "Personal details correction" },
  { value: "contact_change", label: "Contact details change" },
  { value: "department_transfer", label: "Department transfer" },
  { value: "manager_change", label: "Manager change" },
  { value: "position_change", label: "Position change" },
] as const;

type TeamRequestType = (typeof REQUEST_TYPES)[number]["value"];

/** Field names collected into requested_values, per request type. */
const TYPE_FIELDS: Record<TeamRequestType, string[]> = {
  personal_correction: ["title", "first_name", "surname", "preferred_name"],
  contact_change: ["phone", "alt_phone", "personal_email"],
  department_transfer: ["department_id"],
  manager_change: ["manager_employee_id"],
  position_change: ["position_id", "job_title"],
};

/** Option lists prepared by the server page (already RLS-filtered). */
export interface TeamChangeTargets {
  departments: { id: string; name: string }[];
  managers: { id: string; name: string }[];
  positions: { id: string; title: string }[];
}

/** The report the request is about, plus placeholders for current values. */
export interface TeamMember {
  id: string;
  name: string;
  title: string | null;
  firstName: string;
  surname: string;
  preferredName: string | null;
  phone: string | null;
  altPhone: string | null;
  personalEmail: string | null;
  jobTitle: string | null;
}

function TextField({
  id,
  name,
  label,
  placeholder,
  type = "text",
}: {
  id: string;
  name: string;
  label: string;
  placeholder?: string | null;
  type?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type={type}
        placeholder={placeholder ?? undefined}
      />
    </div>
  );
}

/**
 * Manager-side change request dialog. Mirrors the self-service
 * RequestChangeDialog pattern (my/profile): only filled fields travel in
 * requested_values, and every request goes through HR approval.
 */
export function TeamRequestChangeDialog({
  member,
  targets,
}: {
  member: TeamMember;
  targets: TeamChangeTargets;
}) {
  const [open, setOpen] = useState(false);
  const [requestType, setRequestType] =
    useState<TeamRequestType>("personal_correction");

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const type = String(formData.get("request_type") ?? "");
    const fields = TYPE_FIELDS[type as TeamRequestType] ?? [];
    const requested: Record<string, string> = {};
    for (const field of fields) {
      const value = formData.get(`rv_${field}`);
      if (typeof value === "string" && value.trim() !== "") {
        requested[field] = value.trim();
      }
    }
    formData.set("requested_values", JSON.stringify(requested));
    const result = await submitChangeRequestAction(prev, formData);
    if (result.ok) {
      setOpen(false);
      toast.success("Change request submitted for approval.");
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const managerOptions = targets.managers.filter((m) => m.id !== member.id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Request change
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request a change for {member.name}</DialogTitle>
          <DialogDescription>
            Fill in only what should change — everything else stays as it is.
            HR reviews every request before it is applied.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={member.id} />
          <FormError message={failure?.message} />
          <FieldErrors errors={failure?.fieldErrors?.requested_values} />
          <div className="grid gap-2">
            <Label htmlFor={`tcr-type-${member.id}`}>
              What would you like to change?
            </Label>
            <select
              id={`tcr-type-${member.id}`}
              name="request_type"
              value={requestType}
              onChange={(e) =>
                setRequestType(e.target.value as TeamRequestType)
              }
              className={SELECT_CLASS}
            >
              {REQUEST_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.request_type} />
          </div>

          {requestType === "personal_correction" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id={`tcr-title-${member.id}`}
                name="rv_title"
                label="Title"
                placeholder={member.title}
              />
              <TextField
                id={`tcr-first_name-${member.id}`}
                name="rv_first_name"
                label="First name"
                placeholder={member.firstName}
              />
              <TextField
                id={`tcr-surname-${member.id}`}
                name="rv_surname"
                label="Surname"
                placeholder={member.surname}
              />
              <TextField
                id={`tcr-preferred_name-${member.id}`}
                name="rv_preferred_name"
                label="Preferred name"
                placeholder={member.preferredName}
              />
            </div>
          ) : null}

          {requestType === "contact_change" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id={`tcr-phone-${member.id}`}
                name="rv_phone"
                label="Phone"
                placeholder={member.phone}
              />
              <TextField
                id={`tcr-alt_phone-${member.id}`}
                name="rv_alt_phone"
                label="Alternative phone"
                placeholder={member.altPhone}
              />
              <div className="sm:col-span-2">
                <TextField
                  id={`tcr-personal_email-${member.id}`}
                  name="rv_personal_email"
                  label="Personal email"
                  type="email"
                  placeholder={member.personalEmail}
                />
              </div>
            </div>
          ) : null}

          {requestType === "department_transfer" ? (
            <div className="grid gap-2">
              <Label htmlFor={`tcr-department-${member.id}`}>
                New department
              </Label>
              <select
                id={`tcr-department-${member.id}`}
                name="rv_department_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Select a department…</option>
                {targets.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {targets.departments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No departments are visible to your account.
                </p>
              ) : null}
            </div>
          ) : null}

          {requestType === "manager_change" ? (
            <div className="grid gap-2">
              <Label htmlFor={`tcr-manager-${member.id}`}>New manager</Label>
              <select
                id={`tcr-manager-${member.id}`}
                name="rv_manager_employee_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Select a manager…</option>
                {managerOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              {managerOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No other employees are visible to your account.
                </p>
              ) : null}
            </div>
          ) : null}

          {requestType === "position_change" ? (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor={`tcr-position-${member.id}`}>
                  New position
                </Label>
                <select
                  id={`tcr-position-${member.id}`}
                  name="rv_position_id"
                  defaultValue=""
                  className={SELECT_CLASS}
                >
                  <option value="">No change of position</option>
                  {targets.positions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <TextField
                id={`tcr-job_title-${member.id}`}
                name="rv_job_title"
                label="New job title"
                placeholder={member.jobTitle}
              />
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`tcr-reason-${member.id}`}>Reason</Label>
            <Textarea
              id={`tcr-reason-${member.id}`}
              name="reason"
              required
              placeholder="Why is this change needed?"
            />
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`tcr-effective_date-${member.id}`}>
              Effective date
            </Label>
            <Input
              id={`tcr-effective_date-${member.id}`}
              name="effective_date"
              type="date"
              defaultValue={today}
              required
            />
            <FieldErrors errors={failure?.fieldErrors?.effective_date} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
