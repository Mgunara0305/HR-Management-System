"use client";

import { useActionState, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  createLeaveAdjustmentAction,
  decideLeaveAdjustmentAction,
  runAccrualAction,
  runCarryForwardAction,
} from "@/domains/leave/actions";
import {
  createPolicyRuleAction,
  runLeaveReconciliationAction,
  type ReconciliationRow,
} from "@/domains/leave/admin-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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

function CheckboxField({
  id,
  name,
  label,
  defaultChecked,
}: {
  id: string;
  name: string;
  label: string;
  defaultChecked: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} name={name} defaultChecked={defaultChecked} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// New policy rule version
// ---------------------------------------------------------------------------

export interface RuleDefaults {
  accrual_frequency: string;
  accrual_amount: number;
  annual_entitlement_days: number | null;
  max_balance_days: number | null;
  notice_days: number;
  min_request_days: number;
  max_request_days: number | null;
  allow_half_day: boolean;
  reserve_on_pending: boolean;
  carry_forward_max_days: number;
  carry_forward_expiry_months: number | null;
  document_required: boolean;
  hr_verification_required: boolean;
}

const RULE_FALLBACK: RuleDefaults = {
  accrual_frequency: "monthly",
  accrual_amount: 2.5,
  annual_entitlement_days: null,
  max_balance_days: null,
  notice_days: 0,
  min_request_days: 0.5,
  max_request_days: null,
  allow_half_day: true,
  reserve_on_pending: true,
  carry_forward_max_days: 0,
  carry_forward_expiry_months: null,
  document_required: false,
  hr_verification_required: false,
};

export function NewRuleDialog({
  policyId,
  policyName,
  defaults,
}: {
  policyId: string;
  policyName: string;
  defaults: RuleDefaults | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createPolicyRuleAction(prev, formData);
    if (result.ok) {
      toast.success("New rule version saved.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const d = defaults ?? RULE_FALLBACK;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          New rule version
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New rule version — {policyName}</DialogTitle>
          <DialogDescription>
            Rules are effective-dated: the previous version closes the day
            before the new effective date. History is never overwritten.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="policy_id" value={policyId} />

          <div className="grid gap-2">
            <Label htmlFor={`rule-from-${policyId}`}>Effective from</Label>
            <Input
              id={`rule-from-${policyId}`}
              name="effective_from"
              type="date"
              required
              defaultValue={today}
            />
            <FieldErrors errors={failure?.fieldErrors?.effective_from} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`rule-freq-${policyId}`}>Accrual frequency</Label>
              <select
                id={`rule-freq-${policyId}`}
                name="accrual_frequency"
                defaultValue={d.accrual_frequency}
                className={selectClass}
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
                <option value="none">No accrual</option>
              </select>
              <FieldErrors errors={failure?.fieldErrors?.accrual_frequency} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-amount-${policyId}`}>
                Accrual amount (days per event)
              </Label>
              <Input
                id={`rule-amount-${policyId}`}
                name="accrual_amount"
                type="number"
                step="0.01"
                min="0"
                defaultValue={d.accrual_amount}
              />
              <FieldErrors errors={failure?.fieldErrors?.accrual_amount} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-annual-${policyId}`}>
                Annual entitlement (days)
              </Label>
              <Input
                id={`rule-annual-${policyId}`}
                name="annual_entitlement_days"
                type="number"
                step="0.5"
                min="0"
                defaultValue={d.annual_entitlement_days ?? ""}
              />
              <FieldErrors
                errors={failure?.fieldErrors?.annual_entitlement_days}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-cap-${policyId}`}>
                Maximum balance (days)
              </Label>
              <Input
                id={`rule-cap-${policyId}`}
                name="max_balance_days"
                type="number"
                step="0.5"
                min="0"
                defaultValue={d.max_balance_days ?? ""}
              />
              <FieldErrors errors={failure?.fieldErrors?.max_balance_days} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-notice-${policyId}`}>Notice (days)</Label>
              <Input
                id={`rule-notice-${policyId}`}
                name="notice_days"
                type="number"
                step="1"
                min="0"
                defaultValue={d.notice_days}
              />
              <FieldErrors errors={failure?.fieldErrors?.notice_days} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-min-${policyId}`}>
                Minimum request (days)
              </Label>
              <Input
                id={`rule-min-${policyId}`}
                name="min_request_days"
                type="number"
                step="0.5"
                min="0"
                defaultValue={d.min_request_days}
              />
              <FieldErrors errors={failure?.fieldErrors?.min_request_days} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-max-${policyId}`}>
                Maximum request (days)
              </Label>
              <Input
                id={`rule-max-${policyId}`}
                name="max_request_days"
                type="number"
                step="0.5"
                min="0"
                defaultValue={d.max_request_days ?? ""}
              />
              <FieldErrors errors={failure?.fieldErrors?.max_request_days} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-cf-${policyId}`}>
                Carry-forward maximum (days)
              </Label>
              <Input
                id={`rule-cf-${policyId}`}
                name="carry_forward_max_days"
                type="number"
                step="0.5"
                min="0"
                defaultValue={d.carry_forward_max_days}
              />
              <FieldErrors
                errors={failure?.fieldErrors?.carry_forward_max_days}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rule-cfexp-${policyId}`}>
                Carry-forward expiry (months)
              </Label>
              <Input
                id={`rule-cfexp-${policyId}`}
                name="carry_forward_expiry_months"
                type="number"
                step="1"
                min="0"
                defaultValue={d.carry_forward_expiry_months ?? ""}
              />
              <FieldErrors
                errors={failure?.fieldErrors?.carry_forward_expiry_months}
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <CheckboxField
              id={`rule-half-${policyId}`}
              name="allow_half_day"
              label="Allow half days"
              defaultChecked={d.allow_half_day}
            />
            <CheckboxField
              id={`rule-reserve-${policyId}`}
              name="reserve_on_pending"
              label="Reserve balance while pending"
              defaultChecked={d.reserve_on_pending}
            />
            <CheckboxField
              id={`rule-doc-${policyId}`}
              name="document_required"
              label="Supporting document required"
              defaultChecked={d.document_required}
            />
            <CheckboxField
              id={`rule-hr-${policyId}`}
              name="hr_verification_required"
              label="HR verification required"
              defaultChecked={d.hr_verification_required}
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save rule version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Adjustments
// ---------------------------------------------------------------------------

const ADJUSTMENT_KINDS = [
  { value: "manual_credit", label: "Manual credit" },
  { value: "manual_debit", label: "Manual debit" },
  { value: "opening_balance", label: "Opening balance" },
  { value: "encashment", label: "Encashment" },
  { value: "termination_adjustment", label: "Termination adjustment" },
] as const;

export function NewAdjustmentDialog({
  employees,
  leaveTypes,
}: {
  employees: { id: string; name: string }[];
  leaveTypes: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createLeaveAdjustmentAction(prev, formData);
    if (result.ok) {
      toast.success("Adjustment submitted for approval.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          New adjustment
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New balance adjustment</DialogTitle>
          <DialogDescription>
            Adjustments require a second administrator&apos;s approval before
            they post to the immutable leave ledger.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="adj-employee">Employee</Label>
            <select
              id="adj-employee"
              name="employee_id"
              required
              defaultValue=""
              className={selectClass}
            >
              <option value="" disabled>
                Select an employee…
              </option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.employee_id} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="adj-type">Leave type</Label>
              <select
                id="adj-type"
                name="leave_type_id"
                required
                defaultValue=""
                className={selectClass}
              >
                <option value="" disabled>
                  Select a type…
                </option>
                {leaveTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.leave_type_id} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="adj-kind">Kind</Label>
              <select
                id="adj-kind"
                name="kind"
                defaultValue="manual_credit"
                className={selectClass}
              >
                {ADJUSTMENT_KINDS.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.kind} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="adj-amount">Amount (days)</Label>
              <Input
                id="adj-amount"
                name="amount"
                type="number"
                step="0.5"
                min="0.5"
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.amount} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="adj-date">Effective date</Label>
              <Input
                id="adj-date"
                name="effective_date"
                type="date"
                required
                defaultValue={today}
              />
              <FieldErrors errors={failure?.fieldErrors?.effective_date} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="adj-reason">Reason</Label>
            <Textarea
              id="adj-reason"
              name="reason"
              required
              rows={2}
              maxLength={500}
              placeholder="Why the balance is being adjusted…"
            />
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit adjustment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface AdjustmentView {
  id: string;
  employeeName: string;
  typeName: string;
  kindLabel: string;
  amountLabel: string;
  effectiveLabel: string;
  reason: string;
}

export function AdjustmentDecideDialog({
  adjustment,
}: {
  adjustment: AdjustmentView;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject an adjustment.");
      return;
    }
    startTransition(async () => {
      const result = await decideLeaveAdjustmentAction(
        adjustment.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "approve"
            ? "Adjustment approved and posted to the ledger."
            : "Adjustment rejected.",
        );
        setOpen(false);
        setNote("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Decide
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Balance adjustment</DialogTitle>
          <DialogDescription>
            {adjustment.employeeName} · {adjustment.typeName} ·{" "}
            {adjustment.kindLabel} · {adjustment.amountLabel} · effective{" "}
            {adjustment.effectiveLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">
              Reason
            </span>
            <p className="text-sm">{adjustment.reason}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`adj-note-${adjustment.id}`}>
              Decision note{" "}
              <span className="text-muted-foreground">
                (required to reject)
              </span>
            </Label>
            <Textarea
              id={`adj-note-${adjustment.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => decide("reject")}
          >
            {pending ? "Working…" : "Reject"}
          </Button>
          <Button disabled={pending} onClick={() => decide("approve")}>
            {pending ? "Working…" : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Accrual runner
// ---------------------------------------------------------------------------

export function AccrualRunner({ defaultMonth }: { defaultMonth: string }) {
  const [month, setMonth] = useState(defaultMonth);
  const [result, setResult] = useState<{
    processed: number;
    skipped: number;
    dryRun: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (dryRun: boolean) => {
    if (!month) {
      toast.error("Choose a month to accrue.");
      return;
    }
    startTransition(async () => {
      const outcome = await runAccrualAction(`${month}-01`, dryRun);
      if (outcome.ok) {
        setResult({ ...outcome.data, dryRun });
        if (!dryRun) toast.success("Accrual run completed.");
      } else {
        toast.error(outcome.message);
      }
    });
  };

  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="accrual-month">Month</Label>
        <Input
          id="accrual-month"
          type="month"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(true)}
        >
          {pending ? "Working…" : "Preview (dry run)"}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => run(false)}>
          {pending ? "Working…" : "Execute"}
        </Button>
      </div>
      {result ? (
        <p className="text-sm text-muted-foreground">
          {result.dryRun ? "Dry run: " : "Executed: "}
          {result.processed} posting{result.processed === 1 ? "" : "s"}
          {result.dryRun ? " would be created" : " created"}, {result.skipped}{" "}
          skipped.
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Carry-forward runner
// ---------------------------------------------------------------------------

export function CarryForwardRunner({
  years,
}: {
  years: { id: string; label: string }[];
}) {
  const [yearId, setYearId] = useState(years[0]?.id ?? "");
  const [result, setResult] = useState<{
    processed: number;
    skipped: number;
    dryRun: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (dryRun: boolean) => {
    if (!yearId) {
      toast.error("Choose the leave year to carry forward from.");
      return;
    }
    startTransition(async () => {
      const outcome = await runCarryForwardAction(yearId, dryRun);
      if (outcome.ok) {
        setResult({ ...outcome.data, dryRun });
        if (!dryRun) toast.success("Carry-forward run completed.");
      } else {
        toast.error(outcome.message);
      }
    });
  };

  if (years.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No leave years exist yet. Years are created automatically when leave
        activity is recorded.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="cf-year">Carry forward from</Label>
        <select
          id="cf-year"
          value={yearId}
          onChange={(event) => setYearId(event.target.value)}
          className={selectClass}
        >
          {years.map((year) => (
            <option key={year.id} value={year.id}>
              {year.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(true)}
        >
          {pending ? "Working…" : "Preview (dry run)"}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => run(false)}>
          {pending ? "Working…" : "Execute"}
        </Button>
      </div>
      {result ? (
        <p className="text-sm text-muted-foreground">
          {result.dryRun ? "Dry run: " : "Executed: "}
          {result.processed} balance{result.processed === 1 ? "" : "s"}
          {result.dryRun ? " would carry forward" : " carried forward"},{" "}
          {result.skipped} skipped.
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

export function ReconciliationRunner({ companyId }: { companyId: string }) {
  const [rows, setRows] = useState<ReconciliationRow[] | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () => {
    startTransition(async () => {
      const outcome = await runLeaveReconciliationAction(companyId);
      if (outcome.ok) {
        setRows(outcome.data.rows);
      } else {
        toast.error(outcome.message);
      }
    });
  };

  return (
    <div className="grid gap-3">
      <div>
        <Button variant="outline" size="sm" disabled={pending} onClick={run}>
          {pending ? "Checking…" : "Run reconciliation"}
        </Button>
      </div>
      {rows !== null ? (
        rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Ledger and projections agree.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border text-sm">
            <div className="grid min-w-[28rem] grid-cols-5 gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span>Employee</span>
              <span>Type · year</span>
              <span className="text-right">Projected</span>
              <span className="text-right">Ledger</span>
              <span className="text-right">Difference</span>
            </div>
            {rows.map((row, index) => (
              <div
                key={index}
                className="grid min-w-[28rem] grid-cols-5 gap-2 border-b px-3 py-2 last:border-b-0"
              >
                <span className="break-words">{row.employeeName}</span>
                <span className="break-words text-muted-foreground">
                  {row.leaveTypeName} · {row.yearLabel}
                </span>
                <span className="text-right">{row.projected}</span>
                <span className="text-right">{row.ledger}</span>
                <span className="text-right font-medium text-destructive">
                  {row.difference}
                </span>
              </div>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
