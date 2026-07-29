"use client";

import { useActionState, useState, useTransition } from "react";
import {
  BadgeCheck,
  CircleAlert,
  Package,
  PackageOpen,
  Plus,
  Scale,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  acknowledgeAssignmentAction,
  issueAssetAction,
  recordAssetIncidentAction,
  recordAssetReturnAction,
  recordRecoveryDecisionAction,
  saveAssetAction,
  saveAssetCategoryAction,
} from "@/domains/assets/actions";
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
  CONDITION_OPTIONS,
  INCIDENT_TYPE_OPTIONS,
  ISSUE_CONDITION_OPTIONS,
  RECOVERY_DECISION_OPTIONS,
  RECOVERY_REASON_MIN,
  RETURN_OUTCOME_OPTIONS,
  formatMoney,
  outcomeReturnsItem,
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
  disabled,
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
  disabled?: boolean;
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
        disabled={disabled}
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
  disabled,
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
  disabled?: boolean;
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
        disabled={disabled}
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

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export interface CategoryDefaults {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requires_return: boolean;
  useful_life_months: number | null;
  is_archived: boolean;
}

export function AssetCategoryDialog({
  companyId,
  category,
}: {
  companyId: string;
  category?: CategoryDefaults;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ categoryId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveAssetCategoryAction(prev, formData);
    if (result.ok) {
      toast.success(category ? "Category updated." : "Category created.");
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
      title={category ? `Edit ${category.code}` : "New asset category"}
      description="Categories group the register and decide one thing that matters: whether items of this kind have to come back. Offboarding clearance reads that flag rather than guessing from the name."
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
          id="cat-code"
          name="code"
          label="Code"
          required
          maxLength={20}
          placeholder="e.g. IT"
          defaultValue={category?.code ?? ""}
          errors={failure?.fieldErrors?.code}
        />
        <TextField
          id="cat-life"
          name="useful_life_months"
          label="Useful life (months)"
          type="number"
          min="1"
          step="1"
          defaultValue={
            category?.useful_life_months === null ||
            category?.useful_life_months === undefined
              ? ""
              : String(category.useful_life_months)
          }
          errors={failure?.fieldErrors?.useful_life_months}
        />
      </div>
      <TextField
        id="cat-name"
        name="name"
        label="Name"
        required
        maxLength={120}
        defaultValue={category?.name ?? ""}
        errors={failure?.fieldErrors?.name}
      />
      <TextAreaField
        id="cat-description"
        name="description"
        label="Description"
        rows={2}
        maxLength={500}
        defaultValue={category?.description ?? ""}
        errors={failure?.fieldErrors?.description}
      />
      <CheckboxField
        id="cat-requires-return"
        name="requires_return"
        label="Items in this category have to be returned"
        hint="Leave unticked for things nobody expects back, such as branded workwear."
        defaultChecked={category?.requires_return ?? true}
      />
      <CheckboxField
        id="cat-archived"
        name="is_archived"
        label="Archived — do not offer this category for new assets"
        defaultChecked={category?.is_archived ?? false}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export interface AssetDefaults {
  id: string;
  category_id: string;
  asset_tag: string;
  name: string;
  description: string | null;
  serial_number: string | null;
  make: string | null;
  model: string | null;
  branch_id: string | null;
  department_id: string | null;
  purchase_date: string | null;
  purchase_cost: string | number | null;
  currency_code: string | null;
  supplier: string | null;
  warranty_expires_on: string | null;
  condition: string;
  notes: string | null;
}

export function AssetDialog({
  companyId,
  categories,
  branches,
  departments,
  defaultCurrency,
  asset,
}: {
  companyId: string;
  categories: Option[];
  branches: Option[];
  departments: Option[];
  defaultCurrency: string;
  asset?: AssetDefaults;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ assetId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveAssetAction(prev, formData);
    if (result.ok) {
      toast.success(asset ? "Asset updated." : "Asset registered.");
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
        asset ? (
          <Button variant="outline" size="sm">
            Edit asset
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="size-4" aria-hidden />
            Register an asset
          </Button>
        )
      }
      title={asset ? `Edit ${asset.asset_tag}` : "Register an asset"}
      description="Whether the item is available or issued is not asked for here: it follows the live assignment, so the register cannot claim an item is free while somebody is holding it."
      pending={pending}
      submitLabel={asset ? "Save changes" : "Register asset"}
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      {asset ? <input type="hidden" name="asset_id" value={asset.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="asset-tag"
          name="asset_tag"
          label="Asset tag"
          required
          maxLength={40}
          placeholder="e.g. ACA-IT-0007"
          hint="The label on the item itself."
          defaultValue={asset?.asset_tag ?? ""}
          errors={failure?.fieldErrors?.asset_tag}
        />
        <SelectField
          id="asset-category"
          name="category_id"
          label="Category"
          placeholder="Choose a category"
          defaultValue={asset?.category_id ?? ""}
          options={categories.map((c) => ({ value: c.id, label: c.label }))}
          errors={failure?.fieldErrors?.category_id}
        />
      </div>
      <TextField
        id="asset-name"
        name="name"
        label="Name"
        required
        maxLength={150}
        defaultValue={asset?.name ?? ""}
        errors={failure?.fieldErrors?.name}
      />
      <TextAreaField
        id="asset-description"
        name="description"
        label="Description"
        rows={2}
        maxLength={500}
        defaultValue={asset?.description ?? ""}
        errors={failure?.fieldErrors?.description}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="asset-serial"
          name="serial_number"
          label="Serial number"
          maxLength={80}
          defaultValue={asset?.serial_number ?? ""}
          errors={failure?.fieldErrors?.serial_number}
        />
        <TextField
          id="asset-make"
          name="make"
          label="Make"
          maxLength={80}
          defaultValue={asset?.make ?? ""}
          errors={failure?.fieldErrors?.make}
        />
        <TextField
          id="asset-model"
          name="model"
          label="Model"
          maxLength={80}
          defaultValue={asset?.model ?? ""}
          errors={failure?.fieldErrors?.model}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="asset-branch"
          name="branch_id"
          label="Branch"
          placeholder="Not branch-specific"
          defaultValue={asset?.branch_id ?? ""}
          options={branches.map((b) => ({ value: b.id, label: b.label }))}
          errors={failure?.fieldErrors?.branch_id}
        />
        <SelectField
          id="asset-department"
          name="department_id"
          label="Department"
          placeholder="Not department-specific"
          defaultValue={asset?.department_id ?? ""}
          options={departments.map((d) => ({ value: d.id, label: d.label }))}
          errors={failure?.fieldErrors?.department_id}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="asset-purchase-date"
          name="purchase_date"
          label="Purchased on"
          type="date"
          defaultValue={asset?.purchase_date ?? ""}
          errors={failure?.fieldErrors?.purchase_date}
        />
        <TextField
          id="asset-cost"
          name="purchase_cost"
          label="Purchase cost"
          type="number"
          min="0"
          step="0.01"
          hint="Used as the ceiling on any cost recovery."
          defaultValue={
            asset?.purchase_cost === null || asset?.purchase_cost === undefined
              ? ""
              : String(asset.purchase_cost)
          }
          errors={failure?.fieldErrors?.purchase_cost}
        />
        <TextField
          id="asset-currency"
          name="currency_code"
          label="Currency"
          maxLength={3}
          defaultValue={asset?.currency_code ?? defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="asset-supplier"
          name="supplier"
          label="Supplier"
          maxLength={150}
          defaultValue={asset?.supplier ?? ""}
          errors={failure?.fieldErrors?.supplier}
        />
        <TextField
          id="asset-warranty"
          name="warranty_expires_on"
          label="Warranty expires"
          type="date"
          defaultValue={asset?.warranty_expires_on ?? ""}
          errors={failure?.fieldErrors?.warranty_expires_on}
        />
        <SelectField
          id="asset-condition"
          name="condition"
          label="Condition"
          defaultValue={asset?.condition ?? "good"}
          options={CONDITION_OPTIONS}
          errors={failure?.fieldErrors?.condition}
        />
      </div>
      <TextAreaField
        id="asset-notes"
        name="notes"
        label="Notes"
        rows={2}
        maxLength={1000}
        defaultValue={asset?.notes ?? ""}
        errors={failure?.fieldErrors?.notes}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Issue
// ---------------------------------------------------------------------------

export function IssueAssetDialog({
  employees,
  assets,
  assetId,
  triggerLabel = "Issue an asset",
  triggerSize = "sm",
}: {
  employees: Option[];
  assets: Option[];
  /** Fixed when the dialog is opened from a single asset's page. */
  assetId?: string;
  triggerLabel?: string;
  triggerSize?: "xs" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ assignmentId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await issueAssetAction(prev, formData);
    if (result.ok) {
      toast.success("Asset issued. The holder still has to confirm they have it.");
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
        <Button size={triggerSize}>
          <PackageOpen className="size-4" aria-hidden />
          {triggerLabel}
        </Button>
      }
      title="Issue an asset"
      description="This records that a named person holds this item. It is not their acknowledgement — only they can give that, from their own page."
      pending={pending}
      submitLabel="Issue"
      formAction={formAction}
      failure={failure}
    >
      {assetId ? (
        <input type="hidden" name="asset_id" value={assetId} />
      ) : (
        <SelectField
          id="issue-asset"
          name="asset_id"
          label="Asset"
          placeholder="Choose an available asset"
          options={assets.map((a) => ({ value: a.id, label: a.label }))}
          hint="Only items the register shows as available can be issued; the database refuses the rest."
          errors={failure?.fieldErrors?.asset_id}
        />
      )}
      <SelectField
        id="issue-employee"
        name="employee_id"
        label="Issued to"
        placeholder="Choose an employee"
        options={employees.map((e) => ({ value: e.id, label: e.label }))}
        errors={failure?.fieldErrors?.employee_id}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="issue-date"
          name="issued_on"
          label="Issued on"
          type="date"
          required
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.issued_on}
        />
        <TextField
          id="issue-due-back"
          name="expected_return_date"
          label="Due back"
          type="date"
          hint="Leave empty for items with no fixed return date."
          errors={failure?.fieldErrors?.expected_return_date}
        />
      </div>
      <SelectField
        id="issue-condition"
        name="condition_on_issue"
        label="Condition when handed over"
        defaultValue="good"
        options={ISSUE_CONDITION_OPTIONS}
        hint="Recorded now so that nobody is later asked to account for damage that was already there."
        errors={failure?.fieldErrors?.condition_on_issue}
      />
      <TextAreaField
        id="issue-purpose"
        name="purpose"
        label="What it is for"
        rows={2}
        maxLength={500}
        errors={failure?.fieldErrors?.purpose}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Acknowledgement — the employee's own act
// ---------------------------------------------------------------------------

/**
 * The employee's confirmation that they have the item. The dialog states in
 * plain words what is being confirmed, because the acknowledgement is the
 * evidence relied on if the item later goes missing.
 */
export function AcknowledgeAssignmentButton({
  assignmentId,
  assetLabel,
}: {
  assignmentId: string;
  assetLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs">
          <BadgeCheck className="size-4" aria-hidden />
          I have this
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Confirm you have {assetLabel}</DialogTitle>
          <DialogDescription>
            What you are confirming, in plain words.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid list-disc gap-1.5 pl-5 text-sm">
          <li>You have this item and it is in your keeping.</li>
          <li>
            You accept the condition it was recorded in when it was handed over. If
            that is wrong, say so in the note below instead of confirming.
          </li>
          <li>
            You will return it when it is due back, or when you leave. Until then
            the register shows you as the person accountable for it.
          </li>
          <li>
            Confirming does not agree to pay for it if it is later lost or damaged.
            That is a separate decision, taken by a named person with a recorded
            reason, and you are asked for your account of what happened first.
          </li>
        </ul>
        <div className="grid gap-2">
          <Label htmlFor={`ack-note-${assignmentId}`}>
            Note <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id={`ack-note-${assignmentId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Anything that does not match what was recorded — a scratch, a missing charger, the wrong serial number."
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await acknowledgeAssignmentAction(
                  assignmentId,
                  note.trim() || undefined,
                );
                if (result.ok) {
                  toast.success("Receipt confirmed.");
                  setOpen(false);
                  setNote("");
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Saving…" : "Confirm receipt"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Return
// ---------------------------------------------------------------------------

export function ReturnAssetDialog({
  assignmentId,
  assetLabel,
  issuedOn,
}: {
  assignmentId: string;
  assetLabel: string;
  issuedOn: string;
}) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState("returned");
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await recordAssetReturnAction(prev, formData);
      if (result.ok) {
        toast.success("Assignment closed.");
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;
  const cameBack = outcomeReturnsItem(outcome);

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size="xs">
          <Undo2 className="size-4" aria-hidden />
          Take back in
        </Button>
      }
      title={`Close the assignment for ${assetLabel}`}
      description="The condition recorded here is copied onto the asset, so an item that comes back damaged reads as damaged the next time somebody considers issuing it."
      pending={pending}
      submitLabel="Save"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="assignment_id" value={assignmentId} />
      <SelectField
        id={`return-outcome-${assignmentId}`}
        name="outcome"
        label="What happened to it"
        value={outcome}
        onChange={setOutcome}
        options={RETURN_OUTCOME_OPTIONS}
        errors={failure?.fieldErrors?.outcome}
      />
      <TextField
        id={`return-date-${assignmentId}`}
        name="returned_on"
        label="Date"
        type="date"
        required
        min={issuedOn}
        defaultValue={todayIso()}
        errors={failure?.fieldErrors?.returned_on}
      />
      {cameBack ? (
        <SelectField
          id={`return-condition-${assignmentId}`}
          name="condition_on_return"
          label="Condition it came back in"
          defaultValue="good"
          options={CONDITION_OPTIONS}
          errors={failure?.fieldErrors?.condition_on_return}
        />
      ) : (
        <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          The item did not come back, so there is no return condition to record.
          Record the loss as an incident afterwards — that is where the account of
          what happened and any decision about cost belong.
        </p>
      )}
      <TextAreaField
        id={`return-note-${assignmentId}`}
        name="return_note"
        label="Note"
        rows={2}
        maxLength={1000}
        errors={failure?.fieldErrors?.return_note}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Loss, theft and damage
// ---------------------------------------------------------------------------

export function RecordIncidentDialog({
  assetId,
  assetLabel,
  assignments,
  employees,
  defaultCurrency,
  defaultEmployeeId,
  defaultAssignmentId,
}: {
  assetId: string;
  assetLabel: string;
  assignments: Option[];
  employees: Option[];
  defaultCurrency: string;
  defaultEmployeeId?: string;
  defaultAssignmentId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ incidentId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordAssetIncidentAction(prev, formData);
    if (result.ok) {
      toast.success("Incident recorded. No decision about cost has been taken.");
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
        <Button variant="outline" size="sm">
          <CircleAlert className="size-4" aria-hidden />
          Record loss or damage
        </Button>
      }
      title={`Loss or damage — ${assetLabel}`}
      description="This records what happened and nothing else. Whether anybody is asked to contribute towards the cost is a separate decision, taken afterwards and with a reason."
      pending={pending}
      submitLabel="Record incident"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="asset_id" value={assetId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="incident-type"
          name="incident_type"
          label="What happened"
          defaultValue="damage"
          options={INCIDENT_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.incident_type}
        />
        <TextField
          id="incident-date"
          name="occurred_on"
          label="When"
          type="date"
          required
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.occurred_on}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="incident-employee"
          name="employee_id"
          label="Person holding it at the time"
          placeholder="Nobody, or not known"
          defaultValue={defaultEmployeeId ?? ""}
          options={employees.map((e) => ({ value: e.id, label: e.label }))}
          errors={failure?.fieldErrors?.employee_id}
        />
        <SelectField
          id="incident-assignment"
          name="assignment_id"
          label="Assignment"
          placeholder="Not linked to an assignment"
          defaultValue={defaultAssignmentId ?? ""}
          options={assignments.map((a) => ({ value: a.id, label: a.label }))}
          errors={failure?.fieldErrors?.assignment_id}
        />
      </div>
      <TextAreaField
        id="incident-description"
        name="description"
        label="What happened"
        required
        rows={3}
        maxLength={2000}
        placeholder="Enough for somebody who was not there to understand it."
        errors={failure?.fieldErrors?.description}
      />
      <TextAreaField
        id="incident-statement"
        name="employee_statement"
        label="The employee's own account"
        rows={3}
        maxLength={2000}
        hint="Their words, recorded before any decision about cost is taken. Leave empty until you have actually asked them."
        errors={failure?.fieldErrors?.employee_statement}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="incident-cost"
          name="estimated_cost"
          label="Estimated cost"
          type="number"
          min="0"
          step="0.01"
          hint="Caps any recovery."
          errors={failure?.fieldErrors?.estimated_cost}
        />
        <TextField
          id="incident-currency"
          name="currency_code"
          label="Currency"
          maxLength={3}
          defaultValue={defaultCurrency}
          errors={failure?.fieldErrors?.currency_code}
        />
        <TextField
          id="incident-police"
          name="police_reference"
          label="Police reference"
          maxLength={80}
          errors={failure?.fieldErrors?.police_reference}
        />
      </div>
    </FormDialog>
  );
}

export function RecoveryDecisionDialog({
  incidentId,
  assetLabel,
  estimatedCost,
  currency,
}: {
  incidentId: string;
  assetLabel: string;
  estimatedCost: string | number | null;
  currency: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState("no_recovery");
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await recordRecoveryDecisionAction(prev, formData);
      if (result.ok) {
        toast.success("Decision recorded.");
        setOpen(false);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;
  const recovering = decision === "partial_recovery" || decision === "full_recovery";
  const meaning = RECOVERY_DECISION_OPTIONS.find(
    (option) => option.value === decision,
  )?.meaning;
  const ceiling =
    estimatedCost === null || estimatedCost === undefined
      ? null
      : Number(estimatedCost);

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size="xs">
          <Scale className="size-4" aria-hidden />
          Decide the cost
        </Button>
      }
      title={`Cost decision — ${assetLabel}`}
      description="Recovering a cost is a deduction from somebody's pay. It needs an amount and reasoning, and once taken the figure is fixed — a change means a fresh decision, not an edit."
      pending={pending}
      submitLabel="Record decision"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="incident_id" value={incidentId} />
      <SelectField
        id={`recovery-decision-${incidentId}`}
        name="recovery_decision"
        label="Decision"
        value={decision}
        onChange={setDecision}
        options={RECOVERY_DECISION_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
        }))}
        hint={meaning}
        errors={failure?.fieldErrors?.recovery_decision}
      />
      {recovering ? (
        <TextField
          id={`recovery-amount-${incidentId}`}
          name="recovery_amount"
          label="Amount to recover"
          type="number"
          required
          min="0.01"
          step="0.01"
          max={ceiling !== null && Number.isFinite(ceiling) ? String(ceiling) : undefined}
          hint={
            ceiling !== null && Number.isFinite(ceiling)
              ? `The database refuses anything above the estimated cost of ${formatMoney(ceiling, currency)}.`
              : "No estimated cost is recorded against this incident, so nothing caps this figure. Record one first if you can."
          }
          errors={failure?.fieldErrors?.recovery_amount}
        />
      ) : (
        <input type="hidden" name="recovery_amount" value="" />
      )}
      <TextAreaField
        id={`recovery-reason-${incidentId}`}
        name="recovery_reason"
        label="Reasoning"
        required={recovering}
        rows={3}
        maxLength={2000}
        hint={
          recovering
            ? `Required, at least ${RECOVERY_REASON_MIN} characters. This is what the employee is entitled to be told.`
            : "Worth recording even when nothing is being recovered."
        }
        errors={failure?.fieldErrors?.recovery_reason}
      />
      <p className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Package className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Nothing here deducts anything from anybody. It records the decision; the
          deduction itself is raised separately in payroll.
        </span>
      </p>
    </FormDialog>
  );
}
