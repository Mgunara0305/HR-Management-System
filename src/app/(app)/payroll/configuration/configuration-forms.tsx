"use client";

import { useActionState, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { createStatutoryRuleAction } from "@/domains/payroll/actions";
import {
  createDeductionTypeAction,
  createEarningTypeAction,
  createExchangeRateAction,
  createPayrollGroupAction,
  createPayrollPeriodAction,
  saveTaxBandsAction,
  type TaxBandInput,
} from "@/domains/payroll/config-actions";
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
import { FieldErrors, FormError } from "@/components/forms/form-message";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const today = () => new Date().toISOString().slice(0, 10);

export interface Option {
  id: string;
  label: string;
}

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

/** Trigger + dialog scaffold shared by every "create" form on this page. */
function CreateDialog({
  open,
  setOpen,
  triggerLabel,
  title,
  description,
  pending,
  submitLabel,
  formAction,
  failure,
  children,
  wide,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerLabel: string;
  title: string;
  description: string;
  pending: boolean;
  submitLabel: string;
  formAction: (formData: FormData) => void;
  failure?: Extract<ActionResult, { ok: false }>;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={
          wide
            ? "max-h-[90vh] overflow-y-auto sm:max-w-2xl"
            : "max-h-[90vh] overflow-y-auto sm:max-w-lg"
        }
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          {children}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// (a) Payroll groups
// ---------------------------------------------------------------------------

export function NewPayrollGroupDialog({
  companyId,
  defaultCurrency,
}: {
  companyId: string;
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createPayrollGroupAction(prev, formData);
    if (result.ok) {
      toast.success("Payroll group created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <CreateDialog
      open={open}
      setOpen={setOpen}
      triggerLabel="New group"
      title="New payroll group"
      description="A group fixes the pay frequency, currency, and the divisors used to turn a period salary into hourly and daily rates."
      pending={pending}
      submitLabel="Create group"
      formAction={formAction}
      failure={failure}
      wide
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="pg-code">Code</Label>
          <Input id="pg-code" name="code" required placeholder="e.g. MONTHLY" />
          <FieldErrors errors={failure?.fieldErrors?.code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-name">Name</Label>
          <Input id="pg-name" name="name" required placeholder="Monthly staff" />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-frequency">Frequency</Label>
          <select
            id="pg-frequency"
            name="frequency"
            defaultValue="monthly"
            className={selectClass}
          >
            <option value="monthly">Monthly</option>
            <option value="fortnightly">Fortnightly</option>
            <option value="biweekly">Biweekly</option>
            <option value="weekly">Weekly</option>
          </select>
          <FieldErrors errors={failure?.fieldErrors?.frequency} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-currency">Currency</Label>
          <Input
            id="pg-currency"
            name="currency_code"
            required
            maxLength={3}
            defaultValue={defaultCurrency}
          />
          <FieldErrors errors={failure?.fieldErrors?.currency_code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-divisor">Hourly divisor</Label>
          <Input
            id="pg-divisor"
            name="hourly_divisor"
            type="number"
            step="0.01"
            min="1"
            required
            defaultValue="176"
          />
          <p className="text-xs text-muted-foreground">
            Hours in a pay period; the overtime hourly rate is the period salary
            divided by this figure.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.hourly_divisor} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-days">Period days</Label>
          <Input
            id="pg-days"
            name="period_days"
            type="number"
            step="0.01"
            min="1"
            max="31"
            required
            defaultValue="22"
          />
          <p className="text-xs text-muted-foreground">
            Working days per period, used to prorate part periods and unpaid
            leave.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.period_days} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-rounding">Rounding</Label>
          <select
            id="pg-rounding"
            name="rounding_mode"
            defaultValue="half_up"
            className={selectClass}
          >
            <option value="half_up">Half up</option>
            <option value="half_even">Half even</option>
            <option value="down">Down</option>
            <option value="up">Up</option>
          </select>
          <FieldErrors errors={failure?.fieldErrors?.rounding_mode} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pg-dp">Decimal places</Label>
          <Input
            id="pg-dp"
            name="rounding_dp"
            type="number"
            step="1"
            min="0"
            max="4"
            required
            defaultValue="2"
          />
          <FieldErrors errors={failure?.fieldErrors?.rounding_dp} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="pg-footer">Payslip footer</Label>
          <Input
            id="pg-footer"
            name="payslip_footer"
            maxLength={300}
            placeholder="Optional text printed at the foot of every payslip"
          />
          <FieldErrors errors={failure?.fieldErrors?.payslip_footer} />
        </div>
      </div>
    </CreateDialog>
  );
}

// ---------------------------------------------------------------------------
// (b) Periods
// ---------------------------------------------------------------------------

export function NewPayrollPeriodDialog({
  companyId,
  groups,
}: {
  companyId: string;
  groups: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createPayrollPeriodAction(prev, formData);
    if (result.ok) {
      toast.success("Payroll period created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  if (groups.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled>
        <Plus className="size-4" aria-hidden />
        New period
      </Button>
    );
  }

  return (
    <CreateDialog
      open={open}
      setOpen={setOpen}
      triggerLabel="New period"
      title="New payroll period"
      description="Periods belong to a payroll group and carry the payment date and tax year a run reports under."
      pending={pending}
      submitLabel="Create period"
      formAction={formAction}
      failure={failure}
      wide
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-2">
        <Label htmlFor="pp-group">Payroll group</Label>
        <select
          id="pp-group"
          name="payroll_group_id"
          required
          defaultValue={groups[0]?.id ?? ""}
          className={selectClass}
        >
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.label}
            </option>
          ))}
        </select>
        <FieldErrors errors={failure?.fieldErrors?.payroll_group_id} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="pp-code">Code</Label>
          <Input id="pp-code" name="code" required placeholder="e.g. 2026-08" />
          <FieldErrors errors={failure?.fieldErrors?.code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pp-name">Name</Label>
          <Input id="pp-name" name="name" required placeholder="August 2026" />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pp-start">Period start</Label>
          <Input id="pp-start" name="period_start" type="date" required />
          <FieldErrors errors={failure?.fieldErrors?.period_start} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pp-end">Period end</Label>
          <Input id="pp-end" name="period_end" type="date" required />
          <FieldErrors errors={failure?.fieldErrors?.period_end} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pp-payment">Payment date</Label>
          <Input id="pp-payment" name="payment_date" type="date" required />
          <FieldErrors errors={failure?.fieldErrors?.payment_date} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pp-year">Tax year</Label>
          <Input
            id="pp-year"
            name="tax_year"
            type="number"
            step="1"
            min="2000"
            max="2100"
            required
            defaultValue={new Date().getFullYear()}
          />
          <FieldErrors errors={failure?.fieldErrors?.tax_year} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="pp-status">Status</Label>
          <select
            id="pp-status"
            name="status"
            defaultValue="open"
            className={selectClass}
          >
            <option value="open">Open</option>
            <option value="processing">Processing</option>
            <option value="closed">Closed</option>
          </select>
          <FieldErrors errors={failure?.fieldErrors?.status} />
        </div>
      </div>
    </CreateDialog>
  );
}

// ---------------------------------------------------------------------------
// Scope field shared by the group-or-company catalogues
// ---------------------------------------------------------------------------

function ScopeField({
  id,
  companyId,
  companyName,
  failure,
}: {
  id: string;
  companyId: string;
  companyName: string;
  failure?: Extract<ActionResult, { ok: false }>;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Scope</Label>
      <select id={id} name="company_id" defaultValue={companyId} className={selectClass}>
        <option value={companyId}>{companyName} only</option>
        <option value="">Group — every company</option>
      </select>
      <FieldErrors errors={failure?.fieldErrors?.company_id} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// (c) Earning types
// ---------------------------------------------------------------------------

const EARNING_CATEGORIES = [
  { value: "basic", label: "Basic" },
  { value: "overtime", label: "Overtime" },
  { value: "allowance", label: "Allowance" },
  { value: "bonus", label: "Bonus" },
  { value: "commission", label: "Commission" },
  { value: "back_pay", label: "Back pay" },
  { value: "leave_encashment", label: "Leave encashment" },
  { value: "benefit_in_kind", label: "Benefit in kind" },
  { value: "reimbursement", label: "Reimbursement" },
  { value: "other", label: "Other" },
] as const;

export function NewEarningTypeDialog({
  companyId,
  companyName,
}: {
  companyId: string;
  companyName: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createEarningTypeAction(prev, formData);
    if (result.ok) {
      toast.success("Earning type created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <CreateDialog
      open={open}
      setOpen={setOpen}
      triggerLabel="New earning type"
      title="New earning type"
      description="Earning types decide how a payment is taxed and which employer contributions it feeds."
      pending={pending}
      submitLabel="Create earning type"
      formAction={formAction}
      failure={failure}
      wide
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <ScopeField
          id="et-scope"
          companyId={companyId}
          companyName={companyName}
          failure={failure}
        />
        <div className="grid gap-2">
          <Label htmlFor="et-category">Category</Label>
          <select
            id="et-category"
            name="category"
            defaultValue="allowance"
            className={selectClass}
          >
            {EARNING_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.category} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="et-code">Code</Label>
          <Input id="et-code" name="code" required placeholder="e.g. TRANSPORT" />
          <FieldErrors errors={failure?.fieldErrors?.code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="et-name">Name</Label>
          <Input
            id="et-name"
            name="name"
            required
            placeholder="Transport allowance"
          />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="et-portion">Taxable portion</Label>
          <Input
            id="et-portion"
            name="taxable_portion"
            type="number"
            step="0.0001"
            min="0"
            max="1"
            required
            defaultValue="1"
          />
          <p className="text-xs text-muted-foreground">
            1 taxes the whole amount; 0.5 taxes half.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.taxable_portion} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="et-gl">GL account</Label>
          <Input id="et-gl" name="gl_account" maxLength={40} />
          <FieldErrors errors={failure?.fieldErrors?.gl_account} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="et-sort">Sort order</Label>
          <Input
            id="et-sort"
            name="sort_order"
            type="number"
            step="1"
            min="0"
            required
            defaultValue="100"
          />
          <FieldErrors errors={failure?.fieldErrors?.sort_order} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <CheckboxField
          id="et-taxable"
          name="is_taxable"
          label="Taxable"
          defaultChecked
        />
        <CheckboxField
          id="et-ss"
          name="affects_social_security"
          label="Counts towards social security"
          defaultChecked
        />
        <CheckboxField
          id="et-pension"
          name="affects_pension"
          label="Counts towards pension"
          defaultChecked
        />
        <CheckboxField
          id="et-recurring"
          name="is_recurring_default"
          label="Recurring by default"
          defaultChecked={false}
        />
        <CheckboxField
          id="et-prorate"
          name="prorate_on_partial_period"
          label="Prorate on partial periods"
          defaultChecked={false}
        />
      </div>
    </CreateDialog>
  );
}

// ---------------------------------------------------------------------------
// (d) Deduction types
// ---------------------------------------------------------------------------

const DEDUCTION_CATEGORIES = [
  { value: "statutory", label: "Statutory" },
  { value: "pension", label: "Pension" },
  { value: "medical_aid", label: "Medical aid" },
  { value: "loan", label: "Loan" },
  { value: "advance", label: "Advance" },
  { value: "union", label: "Union" },
  { value: "garnishment", label: "Garnishment" },
  { value: "insurance", label: "Insurance" },
  { value: "unpaid_leave", label: "Unpaid leave" },
  { value: "absence", label: "Absence" },
  { value: "asset_recovery", label: "Asset recovery" },
  { value: "staff_purchase", label: "Staff purchase" },
  { value: "voluntary", label: "Voluntary" },
  { value: "other", label: "Other" },
] as const;

export function NewDeductionTypeDialog({
  companyId,
  companyName,
}: {
  companyId: string;
  companyName: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createDeductionTypeAction(prev, formData);
    if (result.ok) {
      toast.success("Deduction type created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <CreateDialog
      open={open}
      setOpen={setOpen}
      triggerLabel="New deduction type"
      title="New deduction type"
      description="Deduction types carry the priority order and whether the amount reduces taxable pay. Statutory deductions are produced by the rule engine, not entered by hand."
      pending={pending}
      submitLabel="Create deduction type"
      formAction={formAction}
      failure={failure}
      wide
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <ScopeField
          id="dt-scope"
          companyId={companyId}
          companyName={companyName}
          failure={failure}
        />
        <div className="grid gap-2">
          <Label htmlFor="dt-category">Category</Label>
          <select
            id="dt-category"
            name="category"
            defaultValue="voluntary"
            className={selectClass}
          >
            {DEDUCTION_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.category} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dt-code">Code</Label>
          <Input id="dt-code" name="code" required placeholder="e.g. UNION" />
          <FieldErrors errors={failure?.fieldErrors?.code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dt-name">Name</Label>
          <Input id="dt-name" name="name" required placeholder="Union subscription" />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dt-priority">Priority</Label>
          <Input
            id="dt-priority"
            name="priority"
            type="number"
            step="1"
            min="0"
            required
            defaultValue="100"
          />
          <p className="text-xs text-muted-foreground">
            Lower numbers are deducted first.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.priority} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="dt-gl">GL account</Label>
          <Input id="dt-gl" name="gl_account" maxLength={40} />
          <FieldErrors errors={failure?.fieldErrors?.gl_account} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <CheckboxField
          id="dt-reduces"
          name="reduces_taxable"
          label="Reduces taxable pay"
          defaultChecked={false}
        />
        <CheckboxField
          id="dt-matched"
          name="employer_matched"
          label="Employer matched"
          defaultChecked={false}
        />
      </div>
    </CreateDialog>
  );
}

// ---------------------------------------------------------------------------
// (e) Statutory rules
// ---------------------------------------------------------------------------

export interface StatutoryRuleDefaults {
  company_id: string | null;
  code: string;
  name: string;
  kind: string;
  calculation: string;
  basis: string;
  employee_rate: number;
  employer_rate: number;
  ceiling_amount: number | null;
  deduction_type_id: string | null;
}

const RULE_KINDS = [
  { value: "income_tax", label: "Income tax" },
  { value: "social_security", label: "Social security" },
  { value: "levy", label: "Levy" },
  { value: "pension", label: "Pension" },
  { value: "other", label: "Other" },
] as const;

const RULE_CALCULATIONS = [
  { value: "progressive_bands", label: "Progressive bands" },
  { value: "percentage", label: "Percentage" },
  { value: "percentage_capped", label: "Percentage, capped" },
  { value: "fixed_amount", label: "Fixed amount" },
] as const;

const RULE_BASES = [
  { value: "taxable_gross", label: "Taxable gross" },
  { value: "gross", label: "Gross" },
  { value: "basic", label: "Basic" },
  { value: "other_rule_result", label: "Another rule's result" },
] as const;

export function StatutoryRuleDialog({
  companyId,
  companyName,
  deductionTypes,
  defaults,
}: {
  companyId: string;
  companyName: string;
  deductionTypes: Option[];
  defaults?: StatutoryRuleDefaults;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createStatutoryRuleAction(prev, formData);
    if (result.ok) {
      toast.success("New statutory rule version saved.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  const isVersion = defaults !== undefined;
  const idPrefix = isVersion ? `sr-${defaults.code}` : "sr-new";
  const scopeLabel = defaults?.company_id ? `${companyName} only` : "Group — every company";

  if (deductionTypes.length === 0) {
    return (
      <Button variant="outline" size={isVersion ? "xs" : "sm"} disabled>
        {isVersion ? "New version" : "New statutory rule"}
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={isVersion ? "xs" : "sm"}>
          {isVersion ? null : <Plus className="size-4" aria-hidden />}
          {isVersion ? "New version" : "New statutory rule"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isVersion ? `New version — ${defaults.code}` : "New statutory rule"}
          </DialogTitle>
          <DialogDescription>
            Saving this version closes the current one the day before the new
            effective date, so payrolls already run keep the rates they used.
            Enter figures only from an authorised published source and record
            that source below.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            {isVersion ? (
              <div className="grid gap-2">
                <Label htmlFor={`${idPrefix}-scope`}>Scope</Label>
                <Input
                  id={`${idPrefix}-scope`}
                  value={scopeLabel}
                  readOnly
                  className="bg-muted/50"
                />
                <input
                  type="hidden"
                  name="company_id"
                  value={defaults.company_id ?? ""}
                />
              </div>
            ) : (
              <ScopeField
                id={`${idPrefix}-scope`}
                companyId={companyId}
                companyName={companyName}
                failure={failure}
              />
            )}
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-code`}>Code</Label>
              <Input
                id={`${idPrefix}-code`}
                name="code"
                required
                readOnly={isVersion}
                className={isVersion ? "bg-muted/50" : undefined}
                defaultValue={defaults?.code ?? ""}
                placeholder="e.g. PAYE"
              />
              <FieldErrors errors={failure?.fieldErrors?.code} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-name`}>Name</Label>
              <Input
                id={`${idPrefix}-name`}
                name="name"
                required
                defaultValue={defaults?.name ?? ""}
                placeholder="Pay As You Earn"
              />
              <FieldErrors errors={failure?.fieldErrors?.name} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-kind`}>Kind</Label>
              <select
                id={`${idPrefix}-kind`}
                name="kind"
                defaultValue={defaults?.kind ?? "income_tax"}
                className={selectClass}
              >
                {RULE_KINDS.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.kind} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-calculation`}>Calculation</Label>
              <select
                id={`${idPrefix}-calculation`}
                name="calculation"
                defaultValue={defaults?.calculation ?? "progressive_bands"}
                className={selectClass}
              >
                {RULE_CALCULATIONS.map((calculation) => (
                  <option key={calculation.value} value={calculation.value}>
                    {calculation.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Progressive rules take their figures from the band table, which
                is managed separately once the version exists.
              </p>
              <FieldErrors errors={failure?.fieldErrors?.calculation} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-basis`}>Basis</Label>
              <select
                id={`${idPrefix}-basis`}
                name="basis"
                defaultValue={defaults?.basis ?? "taxable_gross"}
                className={selectClass}
              >
                {RULE_BASES.map((basis) => (
                  <option key={basis.value} value={basis.value}>
                    {basis.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.basis} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-deduction`}>Deduction type</Label>
              <select
                id={`${idPrefix}-deduction`}
                name="deduction_type_id"
                required
                defaultValue={defaults?.deduction_type_id ?? ""}
                className={selectClass}
              >
                <option value="" disabled>
                  Select a deduction type…
                </option>
                {deductionTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.deduction_type_id} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-emp-rate`}>Employee rate (%)</Label>
              <Input
                id={`${idPrefix}-emp-rate`}
                name="employee_rate"
                type="number"
                step="0.0001"
                min="0"
                max="100"
                defaultValue={defaults?.employee_rate ?? 0}
              />
              <FieldErrors errors={failure?.fieldErrors?.employee_rate} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-empr-rate`}>Employer rate (%)</Label>
              <Input
                id={`${idPrefix}-empr-rate`}
                name="employer_rate"
                type="number"
                step="0.0001"
                min="0"
                max="100"
                defaultValue={defaults?.employer_rate ?? 0}
              />
              <FieldErrors errors={failure?.fieldErrors?.employer_rate} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-ceiling`}>Ceiling amount</Label>
              <Input
                id={`${idPrefix}-ceiling`}
                name="ceiling_amount"
                type="number"
                step="0.01"
                min="0"
                defaultValue={defaults?.ceiling_amount ?? ""}
                placeholder="Leave blank for no ceiling"
              />
              <FieldErrors errors={failure?.fieldErrors?.ceiling_amount} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${idPrefix}-from`}>Effective from</Label>
              <Input
                id={`${idPrefix}-from`}
                name="effective_from"
                type="date"
                required
                defaultValue={today()}
              />
              <FieldErrors errors={failure?.fieldErrors?.effective_from} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-source`}>Source reference</Label>
              <Input
                id={`${idPrefix}-source`}
                name="source_reference"
                required
                minLength={5}
                maxLength={300}
                placeholder="Statutory instrument, circular, or gazette reference and date"
              />
              <p className="text-xs text-muted-foreground">
                Recorded against the version and shown in the table — auditors
                use it to trace every rate back to its published source.
              </p>
              <FieldErrors errors={failure?.fieldErrors?.source_reference} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Tax bands
// ---------------------------------------------------------------------------

export interface BandView {
  band_order: number;
  lower_bound: number;
  upper_bound: number | null;
  rate_percent: number;
  cumulative_at_lower: number | null;
}

interface BandDraft {
  key: string;
  band_order: string;
  lower_bound: string;
  upper_bound: string;
  rate_percent: string;
  cumulative_at_lower: string;
}

function toDraft(band: BandView, index: number): BandDraft {
  return {
    key: `band-${index}-${band.band_order}`,
    band_order: String(band.band_order),
    lower_bound: String(band.lower_bound),
    upper_bound: band.upper_bound === null ? "" : String(band.upper_bound),
    rate_percent: String(band.rate_percent),
    cumulative_at_lower:
      band.cumulative_at_lower === null ? "" : String(band.cumulative_at_lower),
  };
}

export function ManageBandsDialog({
  ruleSetId,
  ruleLabel,
  bands,
}: {
  ruleSetId: string;
  ruleLabel: string;
  bands: BandView[];
}) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<BandDraft[]>(() => bands.map(toDraft));
  const [pending, startTransition] = useTransition();

  const reset = () => setDrafts(bands.map(toDraft));

  const update = (key: string, field: keyof Omit<BandDraft, "key">, value: string) => {
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, [field]: value } : draft)),
    );
  };

  const addBand = () => {
    setDrafts((current) => {
      const nextOrder =
        current.reduce((max, draft) => Math.max(max, Number(draft.band_order) || 0), 0) + 1;
      const previousTop = current[current.length - 1]?.upper_bound ?? "";
      return [
        ...current,
        {
          key: `band-new-${nextOrder}-${Date.now()}`,
          band_order: String(nextOrder),
          lower_bound: previousTop,
          upper_bound: "",
          rate_percent: "",
          cumulative_at_lower: "",
        },
      ];
    });
  };

  const removeBand = (key: string) => {
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  };

  const save = () => {
    if (drafts.length === 0) {
      toast.error("Add at least one band before saving.");
      return;
    }
    const payload: TaxBandInput[] = [];
    for (const draft of drafts) {
      const order = Number(draft.band_order);
      const lower = draft.lower_bound === "" ? 0 : Number(draft.lower_bound);
      const upper = draft.upper_bound === "" ? null : Number(draft.upper_bound);
      const rate = Number(draft.rate_percent);
      const cumulative =
        draft.cumulative_at_lower === "" ? null : Number(draft.cumulative_at_lower);
      if (
        !Number.isFinite(order) ||
        !Number.isFinite(lower) ||
        !Number.isFinite(rate) ||
        draft.rate_percent === "" ||
        (upper !== null && !Number.isFinite(upper)) ||
        (cumulative !== null && !Number.isFinite(cumulative))
      ) {
        toast.error("Every band needs an order, a lower bound, and a rate.");
        return;
      }
      payload.push({
        band_order: order,
        lower_bound: lower,
        upper_bound: upper,
        rate_percent: rate,
        cumulative_at_lower: cumulative,
      });
    }

    startTransition(async () => {
      const result = await saveTaxBandsAction(ruleSetId, payload);
      if (result.ok) {
        toast.success("Bands saved.");
        setOpen(false);
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Manage bands
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Bands — {ruleLabel}</DialogTitle>
          <DialogDescription>
            Bands may only be changed while no locked or paid payroll run has
            used this version. Once a run is locked, publish a new
            effective-dated version instead. Leave the final band&apos;s upper
            bound empty to make it open-ended.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Order</th>
                <th className="px-3 py-2 text-left">Lower bound</th>
                <th className="px-3 py-2 text-left">Upper bound</th>
                <th className="px-3 py-2 text-left">Rate (%)</th>
                <th className="px-3 py-2 text-left">Cumulative at lower</th>
                <th className="w-12 px-3 py-2 text-right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {drafts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                    No bands yet. Add the first band below.
                  </td>
                </tr>
              ) : (
                drafts.map((draft) => (
                  <tr key={draft.key} className="border-b last:border-b-0">
                    <td className="px-3 py-2">
                      <Input
                        aria-label="Band order"
                        type="number"
                        step="1"
                        min="1"
                        value={draft.band_order}
                        onChange={(event) =>
                          update(draft.key, "band_order", event.target.value)
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label="Lower bound"
                        type="number"
                        step="0.01"
                        min="0"
                        value={draft.lower_bound}
                        onChange={(event) =>
                          update(draft.key, "lower_bound", event.target.value)
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label="Upper bound"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Open"
                        value={draft.upper_bound}
                        onChange={(event) =>
                          update(draft.key, "upper_bound", event.target.value)
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label="Rate percent"
                        type="number"
                        step="0.0001"
                        min="0"
                        max="100"
                        value={draft.rate_percent}
                        onChange={(event) =>
                          update(draft.key, "rate_percent", event.target.value)
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label="Cumulative at lower bound"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Optional"
                        value={draft.cumulative_at_lower}
                        onChange={(event) =>
                          update(draft.key, "cumulative_at_lower", event.target.value)
                        }
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove band ${draft.band_order}`}
                        onClick={() => removeBand(draft.key)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div>
          <Button variant="outline" size="sm" onClick={addBand} disabled={pending}>
            <Plus className="size-4" aria-hidden />
            Add band
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save bands"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// (f) Exchange rates
// ---------------------------------------------------------------------------

export function NewExchangeRateDialog({
  companyId,
  companyName,
  defaultCurrency,
}: {
  companyId: string;
  companyName: string;
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createExchangeRateAction(prev, formData);
    if (result.ok) {
      toast.success("Exchange rate recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <CreateDialog
      open={open}
      setOpen={setOpen}
      triggerLabel="New rate"
      title="New exchange rate"
      description="Rates are effective-dated. Saving a new rate closes the open rate for the same pair the day before."
      pending={pending}
      submitLabel="Save rate"
      formAction={formAction}
      failure={failure}
    >
      <ScopeField
        id="fx-scope"
        companyId={companyId}
        companyName={companyName}
        failure={failure}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="fx-from">From currency</Label>
          <Input
            id="fx-from"
            name="from_currency"
            required
            maxLength={3}
            defaultValue={defaultCurrency}
          />
          <FieldErrors errors={failure?.fieldErrors?.from_currency} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fx-to">To currency</Label>
          <Input id="fx-to" name="to_currency" required maxLength={3} placeholder="ZWG" />
          <FieldErrors errors={failure?.fieldErrors?.to_currency} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fx-rate">Rate</Label>
          <Input
            id="fx-rate"
            name="rate"
            type="number"
            step="0.00000001"
            min="0"
            required
          />
          <FieldErrors errors={failure?.fieldErrors?.rate} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fx-from-date">Effective from</Label>
          <Input
            id="fx-from-date"
            name="effective_from"
            type="date"
            required
            defaultValue={today()}
          />
          <FieldErrors errors={failure?.fieldErrors?.effective_from} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="fx-source">Source</Label>
          <Input
            id="fx-source"
            name="source"
            maxLength={200}
            placeholder="e.g. central bank auction rate, 01/08/2026"
          />
          <FieldErrors errors={failure?.fieldErrors?.source} />
        </div>
      </div>
    </CreateDialog>
  );
}
