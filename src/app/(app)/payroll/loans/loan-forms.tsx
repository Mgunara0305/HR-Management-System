"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { decideLoanAction, requestLoanAction } from "@/domains/payroll/actions";
import {
  createLoanTypeAction,
  decideSalaryAdvanceAction,
} from "@/domains/payroll/config-actions";
import { Badge } from "@/components/ui/badge";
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

const plainNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** Currency in en-GB; falls back to a plain amount for unknown codes. */
function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${plainNumber.format(value)}`;
  }
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function humanise(value: string): string {
  return value.replaceAll("_", " ");
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export interface EmployeeOption {
  id: string;
  name: string;
}

export interface LoanTypeOption {
  id: string;
  code: string;
  name: string;
  interest_method: string;
  interest_rate_percent: number;
  max_amount: number | null;
  max_term_months: number | null;
  max_percent_of_net: number;
  currency_code: string;
}

export interface DeductionOption {
  id: string;
  label: string;
}

// ---------------------------------------------------------------------------
// New loan
// ---------------------------------------------------------------------------

function loanTypeHelper(type: LoanTypeOption | undefined): string {
  if (!type) return "Select a loan type to see its interest and limits.";
  const interest =
    type.interest_method === "none"
      ? "Interest free"
      : `${capitalise(humanise(type.interest_method))} interest at ${type.interest_rate_percent}%`;
  const cap =
    type.max_amount === null
      ? "no maximum amount"
      : `maximum ${formatMoney(type.max_amount, type.currency_code)}`;
  const term =
    type.max_term_months === null
      ? "no maximum term"
      : `up to ${type.max_term_months} months`;
  return `${interest} · ${cap} · ${term} · instalments capped at ${type.max_percent_of_net}% of net pay.`;
}

export function NewLoanDialog({
  employees,
  loanTypes,
}: {
  employees: EmployeeOption[];
  loanTypes: LoanTypeOption[];
}) {
  const [open, setOpen] = useState(false);
  const [typeId, setTypeId] = useState(loanTypes[0]?.id ?? "");
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await requestLoanAction(prev, formData);
    if (result.ok) {
      toast.success("Loan submitted for approval.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  const selectedType = useMemo(
    () => loanTypes.find((type) => type.id === typeId),
    [loanTypes, typeId],
  );

  const disabled = employees.length === 0 || loanTypes.length === 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={disabled}>
          <Plus className="size-4" aria-hidden />
          New loan
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New loan</DialogTitle>
          <DialogDescription>
            The loan is raised as pending. A second person holding loan
            management rights approves it, which builds the repayment schedule.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="loan-employee">Employee</Label>
            <select
              id="loan-employee"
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
          <div className="grid gap-2">
            <Label htmlFor="loan-type">Loan type</Label>
            <select
              id="loan-type"
              name="loan_type_id"
              required
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
              className={selectClass}
            >
              {loanTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.code} — {type.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {loanTypeHelper(selectedType)}
            </p>
            <FieldErrors errors={failure?.fieldErrors?.loan_type_id} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="loan-principal">Principal</Label>
              <Input
                id="loan-principal"
                name="principal"
                type="number"
                step="0.01"
                min="0.01"
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.principal} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="loan-term">Term (months)</Label>
              <Input
                id="loan-term"
                name="term_months"
                type="number"
                step="1"
                min="1"
                max="120"
                required
                defaultValue="12"
              />
              <FieldErrors errors={failure?.fieldErrors?.term_months} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="loan-start">First repayment due</Label>
              <Input
                id="loan-start"
                name="start_date"
                type="date"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
              <FieldErrors errors={failure?.fieldErrors?.start_date} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="loan-purpose">Purpose</Label>
            <Textarea id="loan-purpose" name="purpose" rows={2} maxLength={300} />
            <FieldErrors errors={failure?.fieldErrors?.purpose} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit loan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Review a pending loan
// ---------------------------------------------------------------------------

export interface LoanView {
  id: string;
  reference: string;
  employeeName: string;
  typeName: string;
  principal: number;
  totalRepayable: number;
  instalment: number;
  termMonths: number;
  currency: string;
  startDate: string;
  interestMethod: string;
  interestRate: number;
  purpose: string | null;
}

export function LoanReviewDialog({ loan }: { loan: LoanView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length === 0) {
      toast.error("A note is required to reject a loan.");
      return;
    }
    startTransition(async () => {
      const result = await decideLoanAction(loan.id, action, trimmed || undefined);
      if (result.ok) {
        toast.success(
          action === "approve"
            ? "Loan approved and the repayment schedule was created."
            : "Loan rejected.",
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
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Loan {loan.reference}</DialogTitle>
          <DialogDescription>
            {loan.employeeName} · {loan.typeName}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Principal</dt>
            <dd>{formatMoney(loan.principal, loan.currency)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">
              Total repayable
            </dt>
            <dd>{formatMoney(loan.totalRepayable, loan.currency)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Instalment</dt>
            <dd>
              {formatMoney(loan.instalment, loan.currency)} × {loan.termMonths}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Interest</dt>
            <dd>
              {loan.interestMethod === "none"
                ? "Interest free"
                : `${capitalise(humanise(loan.interestMethod))} at ${loan.interestRate}%`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">
              First repayment
            </dt>
            <dd>{formatDate(loan.startDate)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs font-medium text-muted-foreground">Purpose</dt>
            <dd>{loan.purpose ?? "—"}</dd>
          </div>
        </dl>
        <div className="grid gap-2">
          <Label htmlFor={`loan-note-${loan.id}`}>
            Decision note{" "}
            <span className="text-muted-foreground">(required to reject)</span>
          </Label>
          <Textarea
            id={`loan-note-${loan.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            rows={2}
          />
          <p className="text-xs text-muted-foreground">
            You cannot approve a loan raised against your own employee record,
            and approval requires loan management rights in this company.
          </p>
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
// Repayment schedule
// ---------------------------------------------------------------------------

export interface ScheduleRow {
  id: string;
  instalment_no: number;
  due_date: string;
  principal_due: number;
  interest_due: number;
  total_due: number;
  status: string;
}

export interface RepaymentRow {
  id: string;
  paid_on: string;
  amount: number;
  balance_after: number;
  source: string;
}

function scheduleBadgeVariant(
  status: string,
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "paid") return "secondary";
  if (status === "partial") return "default";
  if (status === "waived" || status === "skipped") return "destructive";
  return "outline";
}

export function LoanScheduleDialog({
  loan,
  schedule,
  repayments,
}: {
  loan: Pick<LoanView, "id" | "reference" | "employeeName" | "currency">;
  schedule: ScheduleRow[];
  repayments: RepaymentRow[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Schedule
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Repayments — {loan.reference}</DialogTitle>
          <DialogDescription>
            {loan.employeeName} · the schedule is created on approval;
            repayments are posted by each payroll run.
          </DialogDescription>
        </DialogHeader>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Schedule</h3>
          {schedule.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              No schedule rows. The schedule is built when the loan is approved.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">No.</th>
                    <th className="px-3 py-2 text-left">Due</th>
                    <th className="px-3 py-2 text-right">Principal</th>
                    <th className="px-3 py-2 text-right">Interest</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.map((row) => (
                    <tr key={row.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2">{row.instalment_no}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {formatDate(row.due_date)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMoney(row.principal_due, loan.currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMoney(row.interest_due, loan.currency)}
                      </td>
                      <td className="px-3 py-2 text-right font-medium">
                        {formatMoney(row.total_due, loan.currency)}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={scheduleBadgeVariant(row.status)}>
                          {capitalise(humanise(row.status))}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Recorded repayments</h3>
          {repayments.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              No repayments recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[28rem] text-sm">
                <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-right">Balance after</th>
                    <th className="px-3 py-2 text-left">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {repayments.map((row) => (
                    <tr key={row.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2 whitespace-nowrap">
                        {formatDate(row.paid_on)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMoney(row.amount, loan.currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatMoney(row.balance_after, loan.currency)}
                      </td>
                      <td className="px-3 py-2">
                        {capitalise(humanise(row.source))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Salary advances
// ---------------------------------------------------------------------------

export interface AdvanceView {
  id: string;
  employeeName: string;
  amount: number;
  currency: string;
  reason: string;
}

export function AdvanceDecideDialog({ advance }: { advance: AdvanceView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const decide = (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length < 3) {
      toast.error("Give a reason for rejecting the advance.");
      return;
    }
    startTransition(async () => {
      const result = await decideSalaryAdvanceAction(
        advance.id,
        action,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(
          action === "approve" ? "Advance approved." : "Advance rejected.",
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
          <DialogTitle>Salary advance</DialogTitle>
          <DialogDescription>
            {advance.employeeName} · {formatMoney(advance.amount, advance.currency)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">Reason</span>
            <p className="text-sm">{advance.reason}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`adv-note-${advance.id}`}>
              Decision note{" "}
              <span className="text-muted-foreground">(required to reject)</span>
            </Label>
            <Textarea
              id={`adv-note-${advance.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
            <p className="text-xs text-muted-foreground">
              You cannot decide an advance raised against your own employee
              record.
            </p>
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
// Loan types
// ---------------------------------------------------------------------------

export function NewLoanTypeDialog({
  companyId,
  deductionTypes,
}: {
  companyId: string;
  deductionTypes: DeductionOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createLoanTypeAction(prev, formData);
    if (result.ok) {
      toast.success("Loan type created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          New loan type
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New loan type</DialogTitle>
          <DialogDescription>
            The interest method, limits, and affordability cap applied to every
            loan raised under this type.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="lt-code">Code</Label>
              <Input id="lt-code" name="code" required placeholder="e.g. STAFF" />
              <FieldErrors errors={failure?.fieldErrors?.code} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-name">Name</Label>
              <Input id="lt-name" name="name" required placeholder="Staff loan" />
              <FieldErrors errors={failure?.fieldErrors?.name} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-method">Interest method</Label>
              <select
                id="lt-method"
                name="interest_method"
                defaultValue="none"
                className={selectClass}
              >
                <option value="none">None</option>
                <option value="flat">Flat</option>
                <option value="reducing_balance">Reducing balance</option>
              </select>
              <FieldErrors errors={failure?.fieldErrors?.interest_method} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-rate">Interest rate (%)</Label>
              <Input
                id="lt-rate"
                name="interest_rate_percent"
                type="number"
                step="0.0001"
                min="0"
                max="100"
                required
                defaultValue="0"
              />
              <FieldErrors errors={failure?.fieldErrors?.interest_rate_percent} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-max-amount">Maximum amount</Label>
              <Input
                id="lt-max-amount"
                name="max_amount"
                type="number"
                step="0.01"
                min="0"
                placeholder="Leave blank for no cap"
              />
              <FieldErrors errors={failure?.fieldErrors?.max_amount} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-max-term">Maximum term (months)</Label>
              <Input
                id="lt-max-term"
                name="max_term_months"
                type="number"
                step="1"
                min="1"
                max="240"
                placeholder="Leave blank for no cap"
              />
              <FieldErrors errors={failure?.fieldErrors?.max_term_months} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-max-net">Maximum share of net pay (%)</Label>
              <Input
                id="lt-max-net"
                name="max_percent_of_net"
                type="number"
                step="0.01"
                min="0"
                max="100"
                required
                defaultValue="33.33"
              />
              <p className="text-xs text-muted-foreground">
                Instalments may not exceed this share of net pay.
              </p>
              <FieldErrors errors={failure?.fieldErrors?.max_percent_of_net} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-deduction">Deduction type</Label>
              <select
                id="lt-deduction"
                name="deduction_type_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not linked</option>
                {deductionTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.deduction_type_id} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="lt-guarantor" name="requires_guarantor" />
            <Label htmlFor="lt-guarantor" className="font-normal">
              Requires a guarantor
            </Label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create loan type"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
