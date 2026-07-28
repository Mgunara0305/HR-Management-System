"use client";

import { useActionState, useState } from "react";
import { Banknote, PencilLine } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  saveBankAccountAction,
  setCompensationAction,
} from "@/domains/payroll/actions";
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

const ACCOUNT_TYPES = [
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current / cheque" },
  { value: "transmission", label: "Transmission" },
  { value: "other", label: "Other" },
] as const;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ChangeSalaryDialog({
  employeeId,
  employeeName,
  currentCurrency,
  currentEffectiveFrom,
}: {
  employeeId: string;
  employeeName: string;
  currentCurrency: string | null;
  currentEffectiveFrom: string | null;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await setCompensationAction(prev, formData);
    if (result.ok) {
      toast.success(`Salary updated for ${employeeName}.`);
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <PencilLine className="size-4" aria-hidden />
          Change salary
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change salary</DialogTitle>
          <DialogDescription>
            This opens a new effective-dated salary record for {employeeName}.
            The current record is closed automatically the day before the new
            effective date, so the salary history is preserved in full.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />

          <div className="grid gap-2">
            <Label htmlFor="cmp-basic">New basic salary</Label>
            <Input
              id="cmp-basic"
              name="basic_salary"
              type="number"
              min="0"
              step="0.01"
              required
              inputMode="decimal"
            />
            <FieldErrors errors={failure?.fieldErrors?.basic_salary} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cmp-currency">Currency</Label>
            <Input
              id="cmp-currency"
              name="currency_code"
              defaultValue={currentCurrency ?? "USD"}
              maxLength={3}
              required
              className="uppercase"
            />
            <p className="text-xs text-muted-foreground">
              Three-letter ISO code, for example USD or ZWG.
            </p>
            <FieldErrors errors={failure?.fieldErrors?.currency_code} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cmp-effective">Effective from</Label>
            <Input
              id="cmp-effective"
              name="effective_from"
              type="date"
              defaultValue={today()}
              required
            />
            <p className="text-xs text-muted-foreground">
              {currentEffectiveFrom
                ? `Must fall after the current record, which starts on ${currentEffectiveFrom}.`
                : "The first salary record for this employee."}
            </p>
            <FieldErrors errors={failure?.fieldErrors?.effective_from} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cmp-reason">Reason</Label>
            <Textarea
              id="cmp-reason"
              name="reason"
              required
              placeholder="Annual review, promotion, market adjustment…"
            />
            <p className="text-xs text-muted-foreground">
              Recorded against the change and written to the audit log.
            </p>
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save salary change"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UpdateBankDetailsDialog({
  employeeId,
  employeeName,
  current,
}: {
  employeeId: string;
  employeeName: string;
  current: {
    bank_name: string;
    branch_code: string | null;
    account_name: string;
    account_type: string;
    currency_code: string;
  } | null;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveBankAccountAction(prev, formData);
    if (result.ok) {
      toast.success(`Bank details updated for ${employeeName}.`);
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={current ? "outline" : "default"}>
          <Banknote className="size-4" aria-hidden />
          {current ? "Update bank details" : "Add bank details"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {current ? "Update bank details" : "Add bank details"}
          </DialogTitle>
          <DialogDescription>
            Saving creates a new primary account for {employeeName}. The
            previous account is archived rather than overwritten, and the
            change is written to the audit log. Account numbers never appear in
            the audit payload.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="bank-name">Bank name</Label>
              <Input
                id="bank-name"
                name="bank_name"
                defaultValue={current?.bank_name ?? ""}
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.bank_name} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bank-branch">Branch code</Label>
              <Input
                id="bank-branch"
                name="branch_code"
                defaultValue={current?.branch_code ?? ""}
              />
              <FieldErrors errors={failure?.fieldErrors?.branch_code} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="bank-account-name">Account name</Label>
              <Input
                id="bank-account-name"
                name="account_name"
                defaultValue={current?.account_name ?? ""}
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.account_name} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="bank-account-number">Account number</Label>
              <Input
                id="bank-account-number"
                name="account_number"
                autoComplete="off"
                required
              />
              <p className="text-xs text-muted-foreground">
                Enter the full number. It is stored once and only ever shown
                back masked.
              </p>
              <FieldErrors errors={failure?.fieldErrors?.account_number} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bank-account-type">Account type</Label>
              <select
                id="bank-account-type"
                name="account_type"
                defaultValue={current?.account_type ?? "savings"}
                className={SELECT_CLASS}
              >
                {ACCOUNT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.account_type} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bank-currency">Currency</Label>
              <Input
                id="bank-currency"
                name="currency_code"
                defaultValue={current?.currency_code ?? "USD"}
                maxLength={3}
                required
                className="uppercase"
              />
              <FieldErrors errors={failure?.fieldErrors?.currency_code} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save bank details"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
