"use client";

import { useActionState, useState, useTransition } from "react";
import {
  BadgeDollarSign,
  Check,
  CircleAlert,
  Plus,
  Receipt,
  Send,
  Plane,
  X,
} from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  addExpenseLineAction,
  createExpenseClaimAction,
  createTravelRequestAction,
  decideClaimAction,
  readPricedExpenseLineAction,
  requestTravelAdvanceAction,
  reviewExpenseLineAction,
  saveExpenseCategoryAction,
  saveMileageRateAction,
  savePerDiemRateAction,
  submitExpenseClaimAction,
} from "@/domains/expenses/actions";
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
import {
  DESTINATION_TYPE_OPTIONS,
  LINE_TYPE_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
  formatMoney,
  formatQuantity,
  todayIso,
} from "./format";

export interface Option {
  id: string;
  label: string;
}

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** Trigger + dialog scaffold shared by every form in this module. */
function FormDialog({
  open,
  setOpen,
  trigger,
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
  trigger: React.ReactNode;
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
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

function SelectField({
  id,
  name,
  label,
  options,
  defaultValue,
  value,
  placeholder,
  hint,
  errors,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  value?: string;
  placeholder?: string;
  hint?: string;
  errors?: string[];
  onChange?: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        name={name}
        defaultValue={value === undefined ? (defaultValue ?? "") : undefined}
        value={value}
        className={selectClass}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <FieldErrors errors={errors} />
    </div>
  );
}

function TextField({
  id,
  name,
  label,
  type = "text",
  defaultValue,
  placeholder,
  hint,
  errors,
  required,
  min,
  max,
  step,
  maxLength,
}: {
  id: string;
  name: string;
  label: string;
  type?: string;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  errors?: string[];
  required?: boolean;
  min?: string;
  max?: string;
  step?: string;
  maxLength?: number;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? null : <span className="ml-1 text-muted-foreground">(optional)</span>}
      </Label>
      <Input
        id={id}
        name={name}
        type={type}
        defaultValue={defaultValue}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        maxLength={maxLength}
      />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <FieldErrors errors={errors} />
    </div>
  );
}

function TextAreaField({
  id,
  name,
  label,
  rows = 3,
  defaultValue,
  placeholder,
  hint,
  errors,
  required,
  maxLength,
}: {
  id: string;
  name: string;
  label: string;
  rows?: number;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  errors?: string[];
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? null : <span className="ml-1 text-muted-foreground">(optional)</span>}
      </Label>
      <Textarea
        id={id}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={maxLength}
      />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <FieldErrors errors={errors} />
    </div>
  );
}

function CheckboxField({
  id,
  name,
  label,
  hint,
  defaultChecked,
}: {
  id: string;
  name: string;
  label: string;
  hint?: string;
  defaultChecked?: boolean;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2">
        <Checkbox id={id} name={name} defaultChecked={defaultChecked} />
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
      </div>
      {hint ? <p className="ml-6 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const SOURCE_HINT =
  "Where the figure comes from: the circular, board minute or policy that set it, with its date. A subsistence rate with no provenance is somebody's guess, and it is being paid to people.";

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

export function PerDiemRateDialog({
  companyId,
  defaultCurrency,
  grades,
}: {
  companyId: string;
  defaultCurrency: string;
  grades: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await savePerDiemRateAction(prev, formData);
      if (result.ok) {
        toast.success("Rate version added. The previous one now ends the day before.");
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      wide
      trigger={
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          New per diem rate
        </Button>
      }
      title="New per diem rate"
      description="Rates are effective-dated: this adds a new version and closes the current one the day before it starts, so a claim already priced keeps the rate it was priced at."
      pending={pending}
      submitLabel="Add rate"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="pd-destination-type"
          name="destination_type"
          label="Destination type"
          defaultValue="domestic"
          options={DESTINATION_TYPE_OPTIONS}
          hint="A claim's per diem is priced from the trip's destination type."
          errors={failure?.fieldErrors?.destination_type}
        />
        <TextField
          id="pd-destination"
          name="destination"
          label="Named destination"
          maxLength={120}
          hint="For the record only; pricing uses the type."
          errors={failure?.fieldErrors?.destination}
        />
      </div>
      <SelectField
        id="pd-grade"
        name="grade_id"
        label="Grade"
        placeholder="Applies to every grade"
        options={grades.map((grade) => ({ value: grade.id, label: grade.label }))}
        hint="A grade-specific rate wins over the general one."
        errors={failure?.fieldErrors?.grade_id}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="pd-amount"
          name="daily_amount"
          label="Daily amount"
          type="number"
          required
          min="0"
          step="0.01"
          errors={failure?.fieldErrors?.daily_amount}
        />
        <TextField
          id="pd-currency"
          name="currency_code"
          label="Currency"
          required
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="pd-accommodation"
          name="accommodation_provided_amount"
          label="Rate when accommodation is provided"
          type="number"
          min="0"
          step="0.01"
          hint="Applied automatically when the trip records accommodation as provided."
          errors={failure?.fieldErrors?.accommodation_provided_amount}
        />
        <TextField
          id="pd-meals"
          name="meals_provided_amount"
          label="Rate when meals are provided"
          type="number"
          min="0"
          step="0.01"
          errors={failure?.fieldErrors?.meals_provided_amount}
        />
      </div>
      <TextField
        id="pd-effective-from"
        name="effective_from"
        label="Effective from"
        type="date"
        required
        defaultValue={todayIso()}
        errors={failure?.fieldErrors?.effective_from}
      />
      <TextAreaField
        id="pd-source"
        name="source_reference"
        label="Source"
        required
        rows={2}
        maxLength={300}
        hint={SOURCE_HINT}
        errors={failure?.fieldErrors?.source_reference}
      />
    </FormDialog>
  );
}

export function MileageRateDialog({
  companyId,
  defaultCurrency,
}: {
  companyId: string;
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await saveMileageRateAction(prev, formData);
      if (result.ok) {
        toast.success("Rate version added. The previous one now ends the day before.");
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      wide
      trigger={
        <Button size="sm" variant="outline">
          <Plus className="size-4" aria-hidden />
          New mileage rate
        </Button>
      }
      title="New mileage rate"
      description="The taper is part of the rate, not a rule in code: everything up to the threshold is paid at the headline rate and the remainder at the tapered one, and the database does that arithmetic."
      pending={pending}
      submitLabel="Add rate"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="mr-vehicle"
          name="vehicle_type"
          label="Vehicle type"
          defaultValue="private_car"
          options={VEHICLE_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.vehicle_type}
        />
        <TextField
          id="mr-engine"
          name="engine_size_cc"
          label="Engine size (cc)"
          type="number"
          min="0"
          step="1"
          errors={failure?.fieldErrors?.engine_size_cc}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="mr-rate"
          name="rate_per_km"
          label="Rate per kilometre"
          type="number"
          required
          min="0"
          step="0.0001"
          errors={failure?.fieldErrors?.rate_per_km}
        />
        <TextField
          id="mr-currency"
          name="currency_code"
          label="Currency"
          required
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="mr-threshold"
          name="threshold_km"
          label="Taper starts at (km)"
          type="number"
          min="0"
          step="0.01"
          hint="Leave empty for a flat rate."
          errors={failure?.fieldErrors?.threshold_km}
        />
        <TextField
          id="mr-above"
          name="rate_above_threshold"
          label="Rate beyond the threshold"
          type="number"
          min="0"
          step="0.0001"
          errors={failure?.fieldErrors?.rate_above_threshold}
        />
      </div>
      <TextField
        id="mr-effective-from"
        name="effective_from"
        label="Effective from"
        type="date"
        required
        defaultValue={todayIso()}
        errors={failure?.fieldErrors?.effective_from}
      />
      <TextAreaField
        id="mr-source"
        name="source_reference"
        label="Source"
        required
        rows={2}
        maxLength={300}
        hint={SOURCE_HINT}
        errors={failure?.fieldErrors?.source_reference}
      />
    </FormDialog>
  );
}

export interface ExpenseCategoryDefaults {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requires_receipt: boolean;
  receipt_threshold: number | string | null;
  max_per_claim: number | string | null;
  gl_account: string | null;
  is_taxable: boolean;
  is_archived: boolean;
}

export function ExpenseCategoryDialog({
  companyId,
  category,
}: {
  companyId: string;
  category?: ExpenseCategoryDefaults;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ categoryId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveExpenseCategoryAction(prev, formData);
    if (result.ok) {
      toast.success(category ? "Category updated." : "Category created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  const numberValue = (value: number | string | null | undefined): string =>
    value === null || value === undefined ? "" : String(value);

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        category ? (
          <Button variant="outline" size="xs">
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            New category
          </Button>
        )
      }
      title={category ? `Edit ${category.code}` : "New expense category"}
      description="The receipt rule is enforced at approval, not here: the database refuses to approve a claim where a category that requires a receipt has a line above its threshold with nothing attached."
      pending={pending}
      submitLabel={category ? "Save changes" : "Create category"}
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      {category ? (
        <input type="hidden" name="category_id" value={category.id} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="ec-code"
          name="code"
          label="Code"
          required
          maxLength={20}
          placeholder="e.g. TRAVEL"
          defaultValue={category?.code ?? ""}
          errors={failure?.fieldErrors?.code}
        />
        <TextField
          id="ec-name"
          name="name"
          label="Name"
          required
          maxLength={120}
          defaultValue={category?.name ?? ""}
          errors={failure?.fieldErrors?.name}
        />
      </div>
      <TextAreaField
        id="ec-description"
        name="description"
        label="Description"
        rows={2}
        maxLength={500}
        defaultValue={category?.description ?? ""}
        errors={failure?.fieldErrors?.description}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="ec-threshold"
          name="receipt_threshold"
          label="Receipt threshold"
          type="number"
          min="0"
          step="0.01"
          hint="Above this, a receipt is required."
          defaultValue={numberValue(category?.receipt_threshold)}
          errors={failure?.fieldErrors?.receipt_threshold}
        />
        <TextField
          id="ec-max"
          name="max_per_claim"
          label="Maximum per claim"
          type="number"
          min="0"
          step="0.01"
          defaultValue={numberValue(category?.max_per_claim)}
          errors={failure?.fieldErrors?.max_per_claim}
        />
        <TextField
          id="ec-gl"
          name="gl_account"
          label="GL account"
          maxLength={40}
          defaultValue={category?.gl_account ?? ""}
          errors={failure?.fieldErrors?.gl_account}
        />
      </div>
      <CheckboxField
        id="ec-requires-receipt"
        name="requires_receipt"
        label="A receipt is required for this category"
        defaultChecked={category?.requires_receipt ?? true}
      />
      <CheckboxField
        id="ec-taxable"
        name="is_taxable"
        label="Reimbursements in this category are taxable"
        defaultChecked={category?.is_taxable ?? false}
      />
      <CheckboxField
        id="ec-archived"
        name="is_archived"
        label="Archived — do not offer this category on new lines"
        defaultChecked={category?.is_archived ?? false}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Travel
// ---------------------------------------------------------------------------

export function TravelRequestDialog({
  companyId,
  employeeId,
  defaultCurrency,
}: {
  companyId: string;
  employeeId: string;
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ travelRequestId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createTravelRequestAction(prev, formData);
    if (result.ok) {
      toast.success("Travel request submitted.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      wide
      trigger={
        <Button size="sm" variant="outline">
          <Plane className="size-4" aria-hidden />
          Request travel
        </Button>
      }
      title="Request travel"
      description="The destination type and whether accommodation or meals are laid on are not paperwork: a per diem line on a claim against this trip is priced from them."
      pending={pending}
      submitLabel="Submit request"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="employee_id" value={employeeId} />
      <TextAreaField
        id="tr-purpose"
        name="purpose"
        label="What the trip is for"
        required
        rows={2}
        maxLength={500}
        errors={failure?.fieldErrors?.purpose}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="tr-destination"
          name="destination"
          label="Destination"
          required
          maxLength={150}
          errors={failure?.fieldErrors?.destination}
        />
        <SelectField
          id="tr-destination-type"
          name="destination_type"
          label="Destination type"
          defaultValue="domestic"
          options={DESTINATION_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.destination_type}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="tr-depart"
          name="depart_on"
          label="Departs"
          type="date"
          required
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.depart_on}
        />
        <TextField
          id="tr-return"
          name="return_on"
          label="Returns"
          type="date"
          required
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.return_on}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="tr-transport"
          name="transport_mode"
          label="Transport"
          maxLength={80}
          errors={failure?.fieldErrors?.transport_mode}
        />
        <TextField
          id="tr-cost"
          name="estimated_cost"
          label="Estimated cost"
          type="number"
          min="0"
          step="0.01"
          errors={failure?.fieldErrors?.estimated_cost}
        />
        <TextField
          id="tr-currency"
          name="currency_code"
          label="Currency"
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
      <CheckboxField
        id="tr-accommodation-required"
        name="accommodation_required"
        label="Accommodation is needed"
      />
      <CheckboxField
        id="tr-accommodation-provided"
        name="accommodation_provided"
        label="Accommodation is being provided"
        hint="Ticking this reduces the per diem to the accommodation-provided rate, where one is configured."
      />
      <CheckboxField
        id="tr-meals-provided"
        name="meals_provided"
        label="Meals are being provided"
        hint="Ticking this reduces the per diem to the meals-provided rate, where one is configured."
      />
    </FormDialog>
  );
}

export function TravelAdvanceDialog({
  travelRequestId,
  tripLabel,
  defaultCurrency,
}: {
  travelRequestId: string;
  tripLabel: string;
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await requestTravelAdvanceAction(prev, formData);
      if (result.ok) {
        toast.success("Advance requested.");
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size="xs">
          <BadgeDollarSign className="size-4" aria-hidden />
          Ask for an advance
        </Button>
      }
      title={`Advance for ${tripLabel}`}
      description="An advance is not a payment: it is accounted for afterwards against your claim, and whatever is not spent comes back."
      pending={pending}
      submitLabel="Request advance"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="travel_request_id" value={travelRequestId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`ta-amount-${travelRequestId}`}
          name="amount"
          label="Amount"
          type="number"
          required
          min="0.01"
          step="0.01"
          errors={failure?.fieldErrors?.amount}
        />
        <TextField
          id={`ta-currency-${travelRequestId}`}
          name="currency_code"
          label="Currency"
          required
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

export function NewClaimDialog({
  companyId,
  employeeId,
  defaultCurrency,
  trips,
}: {
  companyId: string;
  employeeId: string;
  defaultCurrency: string;
  trips: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ claimId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createExpenseClaimAction(prev, formData);
    if (result.ok) {
      toast.success("Claim opened. Add its lines, then submit it.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button size="sm">
          <Receipt className="size-4" aria-hidden />
          Start a claim
        </Button>
      }
      title="Start a claim"
      description="A claim opens as a draft with no totals. The totals follow its lines and are never typed in."
      pending={pending}
      submitLabel="Open claim"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="employee_id" value={employeeId} />
      <TextField
        id="claim-title"
        name="title"
        label="Title"
        required
        maxLength={150}
        placeholder="e.g. Bulawayo stock-take, 13–16 July"
        errors={failure?.fieldErrors?.title}
      />
      <SelectField
        id="claim-trip"
        name="travel_request_id"
        label="Against a trip"
        placeholder="Not linked to a trip"
        options={trips.map((trip) => ({ value: trip.id, label: trip.label }))}
        hint="Linking the trip is what lets the database price per diem from its destination type and from whether meals or accommodation were laid on."
        errors={failure?.fieldErrors?.travel_request_id}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="claim-from"
          name="claim_period_start"
          label="Period from"
          type="date"
          errors={failure?.fieldErrors?.claim_period_start}
        />
        <TextField
          id="claim-to"
          name="claim_period_end"
          label="Period to"
          type="date"
          errors={failure?.fieldErrors?.claim_period_end}
        />
        <TextField
          id="claim-currency"
          name="currency_code"
          label="Currency"
          required
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
    </FormDialog>
  );
}

/**
 * The claim builder.
 *
 * A per diem line asks for days and a mileage line asks for kilometres, and
 * neither offers an amount field: `app.price_expense_line` resolves the
 * effective-dated rate and writes the figure itself. After the insert the line
 * is read back so the claimant is told what the database actually priced,
 * rather than what this form guessed — nothing here multiplies a rate by a
 * quantity.
 */
export function AddExpenseLineDialog({
  claimId,
  claimCurrency,
  categories,
}: {
  claimId: string;
  claimCurrency: string;
  categories: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [lineType, setLineType] = useState<string>("receipt");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ lineId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addExpenseLineAction(prev, formData);
    if (!result.ok) {
      // A refusal from the database — a claim already decided, or a date with no
      // rate configured — is surfaced in its own words. Field-level validation
      // is already shown against the fields themselves.
      if (!result.fieldErrors) toast.error(result.message);
      return result;
    }

    // Read the row back: for a per diem or mileage line the amount on screen
    // has to be the one the database wrote, not one computed here.
    const priced = await readPricedExpenseLineAction(result.data.lineId);
    if (priced.ok && (priced.data.lineType === "per_diem" || priced.data.lineType === "mileage")) {
      const basis =
        priced.data.lineType === "per_diem"
          ? formatQuantity(priced.data.perDiemDays, "days")
          : formatQuantity(priced.data.distanceKm, "km");
      toast.success(
        `Line added. The database priced ${basis} at ${formatMoney(
          priced.data.amountClaimed,
          priced.data.currencyCode,
        )}.`,
      );
    } else {
      toast.success("Line added.");
    }
    setOpen(false);
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  const selected = LINE_TYPE_OPTIONS.find((option) => option.value === lineType);
  const priced = selected?.pricedByDatabase ?? false;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      wide
      trigger={
        <Button variant="outline" size="xs">
          <Plus className="size-4" aria-hidden />
          Add a line
        </Button>
      }
      title="Add a line"
      description="Per diem and mileage are priced by the database from the rate in force on the line's date. You give the days or the distance; the amount is not yours or ours to type."
      pending={pending}
      submitLabel="Add line"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="claim_id" value={claimId} />
      <SelectField
        id={`line-type-${claimId}`}
        name="line_type"
        label="Kind of line"
        value={lineType}
        onChange={setLineType}
        options={LINE_TYPE_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
        }))}
        hint={selected?.hint}
        errors={failure?.fieldErrors?.line_type}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id={`line-category-${claimId}`}
          name="category_id"
          label="Category"
          placeholder="Choose a category"
          options={categories.map((category) => ({
            value: category.id,
            label: category.label,
          }))}
          errors={failure?.fieldErrors?.category_id}
        />
        <TextField
          id={`line-date-${claimId}`}
          name="expense_date"
          label="Date"
          type="date"
          required
          defaultValue={todayIso()}
          hint={
            priced
              ? "The rate in force on this date is the one that will be used."
              : undefined
          }
          errors={failure?.fieldErrors?.expense_date}
        />
      </div>
      <TextField
        id={`line-description-${claimId}`}
        name="description"
        label="What this line is for"
        required
        maxLength={500}
        errors={failure?.fieldErrors?.description}
      />

      {lineType === "per_diem" ? (
        <>
          <TextField
            id={`line-days-${claimId}`}
            name="per_diem_days"
            label="Days away"
            type="number"
            required
            min="0.5"
            max="366"
            step="0.5"
            hint="Half days are allowed. The daily figure comes from the per diem rate the database resolves for the trip's destination type, your grade and this date."
            errors={failure?.fieldErrors?.per_diem_days}
          />
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            There is no amount field here on purpose. The amount is resolved from
            the effective-dated per diem rate, so a rate change cannot be applied
            selectively and nobody can pick their own figure by picking their own
            arithmetic.
          </p>
        </>
      ) : null}

      {lineType === "mileage" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id={`line-distance-${claimId}`}
              name="distance_km"
              label="Distance (km)"
              type="number"
              required
              min="0.1"
              step="0.1"
              errors={failure?.fieldErrors?.distance_km}
            />
            <SelectField
              id={`line-vehicle-${claimId}`}
              name="vehicle_type"
              label="Vehicle"
              defaultValue="private_car"
              options={VEHICLE_TYPE_OPTIONS}
              hint="Anything with no configured rate falls back to the private car rate."
              errors={failure?.fieldErrors?.vehicle_type}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id={`line-from-${claimId}`}
              name="journey_from"
              label="From"
              maxLength={150}
              errors={failure?.fieldErrors?.journey_from}
            />
            <TextField
              id={`line-to-${claimId}`}
              name="journey_to"
              label="To"
              maxLength={150}
              errors={failure?.fieldErrors?.journey_to}
            />
          </div>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            There is no amount field here on purpose. The amount is resolved from
            the effective-dated mileage rate, including any taper beyond its
            threshold, by the database.
          </p>
        </>
      ) : null}

      {priced ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              id={`line-amount-${claimId}`}
              name="amount_claimed"
              label="Amount spent"
              type="number"
              required
              min="0.01"
              step="0.01"
              errors={failure?.fieldErrors?.amount_claimed}
            />
            <TextField
              id={`line-currency-${claimId}`}
              name="currency_code"
              label="Currency"
              maxLength={3}
              defaultValue={claimCurrency}
              errors={failure?.fieldErrors?.currency_code}
            />
            <TextField
              id={`line-rate-${claimId}`}
              name="exchange_rate"
              label="Exchange rate"
              type="number"
              min="0.000001"
              step="0.000001"
              hint={`Only if you paid in something other than ${claimCurrency}.`}
              errors={failure?.fieldErrors?.exchange_rate}
            />
          </div>
          <TextField
            id={`line-merchant-${claimId}`}
            name="merchant"
            label="Who you paid"
            maxLength={150}
            errors={failure?.fieldErrors?.merchant}
          />
        </>
      )}
    </FormDialog>
  );
}

/** Send a draft claim to a reviewer. */
export function SubmitClaimButton({
  claimId,
  lineCount,
}: {
  claimId: string;
  lineCount: number;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="xs"
      disabled={pending || lineCount === 0}
      onClick={() =>
        startTransition(async () => {
          const result = await submitExpenseClaimAction(claimId);
          if (result.ok) {
            toast.success("Claim submitted for review.");
          } else {
            toast.error(result.message);
          }
        })
      }
    >
      <Send className="size-4" aria-hidden />
      {pending ? "Submitting…" : "Submit claim"}
    </Button>
  );
}

/**
 * One line's review decision.
 *
 * Approving less than was claimed is an ordinary outcome, but the claimant is
 * entitled to be told why, so the note becomes required as soon as the figure
 * drops. The database counts the reviewed lines at the moment of approval; this
 * dialog only records one of them.
 */
export function ReviewLineDialog({
  lineId,
  description,
  claimedAmount,
  currency,
  currentApproved,
  currentNote,
}: {
  lineId: string;
  description: string;
  claimedAmount: number | string | null;
  currency: string;
  currentApproved: number | string | null;
  currentNote: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await reviewExpenseLineAction(prev, formData);
      if (result.ok) {
        toast.success("Line reviewed.");
        setOpen(false);
      } else if (!result.fieldErrors) {
        // "This claim has been decided — its lines cannot be changed." and the
        // rest come from the database; they are shown as written.
        toast.error(result.message);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;
  const claimed = claimedAmount === null ? null : Number(claimedAmount);

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size="xs">
          {currentApproved === null ? "Review" : "Change"}
        </Button>
      }
      title="Review this line"
      description={description}
      pending={pending}
      submitLabel="Save decision"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="line_id" value={lineId} />
      <TextField
        id={`review-amount-${lineId}`}
        name="amount_approved"
        label="Amount payable"
        type="number"
        required
        min="0"
        step="0.01"
        max={claimed !== null && Number.isFinite(claimed) ? String(claimed) : undefined}
        defaultValue={
          currentApproved === null
            ? claimed === null
              ? ""
              : String(claimed)
            : String(currentApproved)
        }
        hint={
          claimed === null
            ? "You cannot approve more than was claimed."
            : `Claimed: ${formatMoney(claimed, currency)}. You cannot approve more than that.`
        }
        errors={failure?.fieldErrors?.amount_approved}
      />
      <TextAreaField
        id={`review-note-${lineId}`}
        name="review_note"
        label="Note to the claimant"
        rows={3}
        maxLength={1000}
        defaultValue={currentNote ?? ""}
        hint="Required if you approve less than was claimed — the claimant can read it."
        errors={failure?.fieldErrors?.review_note}
      />
    </FormDialog>
  );
}

/**
 * Approve, reject or pay.
 *
 * Every refusal comes from `decide_expense_claim` and is passed back word for
 * word: approving your own claim, approving with a line still unreviewed,
 * approving where a required receipt is missing. Re-deriving those checks here
 * would race with whoever is reviewing the last line.
 */
export function ClaimDecisionActions({
  claimId,
  status,
  canApprove,
  canPay,
}: {
  claimId: string;
  status: string;
  canApprove: boolean;
  canPay: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");

  const reviewable = status === "submitted" || status === "under_review";
  const payable = status === "approved" || status === "partially_approved";
  const showApprove = canApprove && reviewable;
  const showPay = canPay && payable;

  const decide = (
    action: "approve" | "reject" | "pay",
    success: string,
    note?: string,
    onDone?: () => void,
  ) => {
    startTransition(async () => {
      const result = await decideClaimAction(claimId, action, note);
      if (result.ok) {
        toast.success(success);
        onDone?.();
      } else {
        toast.error(result.message);
      }
    });
  };

  if (!showApprove && !showPay) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {showApprove ? (
        <>
          <Button
            disabled={pending}
            onClick={() => decide("approve", "Claim approved.")}
          >
            <Check className="size-4" aria-hidden />
            {pending ? "Working…" : "Approve"}
          </Button>

          <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
            <DialogTrigger asChild>
              <Button variant="destructive">
                <X className="size-4" aria-hidden />
                Reject
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Reject this claim?</DialogTitle>
                <DialogDescription>
                  The reason is recorded on the claim and the claimant reads it.
                  Rejecting a claim is telling somebody they are not getting money
                  back that they have already spent, so the reason has to be one
                  they can act on.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor={`reject-reason-${claimId}`}>
                  Reason{" "}
                  <span className="text-muted-foreground">
                    (required, at least 5 characters)
                  </span>
                </Label>
                <Textarea
                  id={`reject-reason-${claimId}`}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  maxLength={1000}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setRejectOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={() =>
                    decide("reject", "Claim rejected.", reason.trim(), () => {
                      setRejectOpen(false);
                      setReason("");
                    })
                  }
                >
                  {pending ? "Working…" : "Reject claim"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}

      {showPay ? (
        <Dialog open={payOpen} onOpenChange={setPayOpen}>
          <DialogTrigger asChild>
            <Button>
              <BadgeDollarSign className="size-4" aria-hidden />
              Mark paid
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Mark this claim as paid</DialogTitle>
              <DialogDescription>
                Record the bank reference once the money has actually gone out.
                Releasing money is a different act from approving it, and a
                different permission.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`pay-reference-${claimId}`}>Payment reference</Label>
              <Input
                id={`pay-reference-${claimId}`}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={120}
                placeholder="e.g. EFT-2026-07-28-014"
              />
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setPayOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  decide("pay", "Claim marked as paid.", reference.trim(), () => {
                    setPayOpen(false);
                    setReference("");
                  })
                }
              >
                {pending ? "Working…" : "Mark paid"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** A one-line reminder that a placeholder rate is a defect, not configuration. */
export function PlaceholderRateNotice({ count }: { count: number }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {count === 1
          ? "One rate below is a development placeholder"
          : `${count} rates below are development placeholders`}{" "}
        — nobody approved the figure. Anything priced from them is wrong, and it
        is wrong in somebody&rsquo;s pay. Replace them with authorised rates,
        carrying their real source and approver, before anybody is reimbursed.
      </span>
    </div>
  );
}
