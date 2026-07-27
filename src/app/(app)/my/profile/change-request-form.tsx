"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { FilePen } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  cancelChangeRequestAction,
  submitChangeRequestAction,
} from "@/domains/employees/change-actions";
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

const REQUEST_TYPES = [
  { value: "personal_correction", label: "Personal details correction" },
  { value: "contact_change", label: "Contact details change" },
  { value: "address_change", label: "Address change" },
] as const;

type SelfRequestType = (typeof REQUEST_TYPES)[number]["value"];

/** Field names collected into requested_values, per request type. */
const TYPE_FIELDS: Record<SelfRequestType, string[]> = {
  personal_correction: [
    "title",
    "first_name",
    "surname",
    "preferred_name",
    "marital_status",
  ],
  contact_change: ["phone", "alt_phone", "personal_email"],
  address_change: ["line1", "line2", "city", "province"],
};

const MARITAL_STATUSES = [
  "single",
  "married",
  "divorced",
  "widowed",
  "other",
] as const;

/** Current values shown as placeholders — never pre-filled, so only the
 *  fields the user actually types travel in requested_values. */
export interface CurrentSelfValues {
  title?: string | null;
  first_name?: string | null;
  surname?: string | null;
  preferred_name?: string | null;
  marital_status?: string | null;
  phone?: string | null;
  alt_phone?: string | null;
  personal_email?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  province?: string | null;
}

function TextField({
  id,
  name,
  label,
  placeholder,
  type = "text",
  errors,
}: {
  id: string;
  name: string;
  label: string;
  placeholder?: string | null;
  type?: string;
  errors?: string[];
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
      <FieldErrors errors={errors} />
    </div>
  );
}

export function RequestChangeDialog({
  employeeId,
  current,
}: {
  employeeId: string;
  current: CurrentSelfValues;
}) {
  const [open, setOpen] = useState(false);
  const [requestType, setRequestType] =
    useState<SelfRequestType>("personal_correction");

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const type = String(formData.get("request_type") ?? "");
    const fields = TYPE_FIELDS[type as SelfRequestType] ?? [];
    const requested: Record<string, string> = {};
    for (const field of fields) {
      const value = formData.get(`rv_${field}`);
      if (typeof value === "string" && value.trim() !== "") {
        requested[field] = value.trim();
      }
    }
    formData.set("requested_values", JSON.stringify(requested));
    return submitChangeRequestAction(prev, formData);
  }, undefined);

  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      toast.success("Change request submitted for approval.");
    }
  }, [state]);

  const failure = state && !state.ok ? state : undefined;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <FilePen className="size-4" aria-hidden />
          Request a change
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request a change</DialogTitle>
          <DialogDescription>
            Fill in only the fields you want changed — everything else stays
            as it is. HR reviews every request before it is applied.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <FieldErrors errors={failure?.fieldErrors?.requested_values} />
          <div className="grid gap-2">
            <Label htmlFor="cr-type">What would you like to change?</Label>
            <select
              id="cr-type"
              name="request_type"
              value={requestType}
              onChange={(e) =>
                setRequestType(e.target.value as SelfRequestType)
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
                id="cr-title"
                name="rv_title"
                label="Title"
                placeholder={current.title}
              />
              <TextField
                id="cr-first_name"
                name="rv_first_name"
                label="First name"
                placeholder={current.first_name}
              />
              <TextField
                id="cr-surname"
                name="rv_surname"
                label="Surname"
                placeholder={current.surname}
              />
              <TextField
                id="cr-preferred_name"
                name="rv_preferred_name"
                label="Preferred name"
                placeholder={current.preferred_name}
              />
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="cr-marital_status">Marital status</Label>
                <select
                  id="cr-marital_status"
                  name="rv_marital_status"
                  defaultValue=""
                  className={SELECT_CLASS}
                >
                  <option value="">
                    No change
                    {current.marital_status &&
                    current.marital_status !== "unspecified"
                      ? ` (currently ${current.marital_status})`
                      : ""}
                  </option>
                  {MARITAL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {requestType === "contact_change" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="cr-phone"
                name="rv_phone"
                label="Phone"
                placeholder={current.phone}
              />
              <TextField
                id="cr-alt_phone"
                name="rv_alt_phone"
                label="Alternative phone"
                placeholder={current.alt_phone}
              />
              <div className="sm:col-span-2">
                <TextField
                  id="cr-personal_email"
                  name="rv_personal_email"
                  label="Personal email"
                  type="email"
                  placeholder={current.personal_email}
                />
              </div>
            </div>
          ) : null}

          {requestType === "address_change" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <TextField
                  id="cr-line1"
                  name="rv_line1"
                  label="Address line 1"
                  placeholder={current.line1}
                />
              </div>
              <div className="sm:col-span-2">
                <TextField
                  id="cr-line2"
                  name="rv_line2"
                  label="Address line 2"
                  placeholder={current.line2}
                />
              </div>
              <TextField
                id="cr-city"
                name="rv_city"
                label="City"
                placeholder={current.city}
              />
              <TextField
                id="cr-province"
                name="rv_province"
                label="Province"
                placeholder={current.province}
              />
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="cr-reason">Reason</Label>
            <Textarea
              id="cr-reason"
              name="reason"
              required
              placeholder="Why is this change needed?"
            />
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cr-effective_date">Effective date</Label>
            <Input
              id="cr-effective_date"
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

export function CancelChangeRequestButton({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Cancel
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this change request?</DialogTitle>
          <DialogDescription>
            The request will be withdrawn before it is reviewed. You can
            submit a new request at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep request
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await cancelChangeRequestAction(requestId);
                if (result.ok) {
                  toast.success("Change request cancelled.");
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Cancelling…" : "Cancel request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
