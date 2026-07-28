"use client";

import { useActionState, useState, useTransition } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  HeartPulse,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Undo2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  acknowledgePpeIssueAction,
  addIncidentPersonAction,
  addInspectionFindingAction,
  closeIncidentAction,
  completeCorrectiveActionAction,
  createCorrectiveActionAction,
  issuePpeAction,
  recordInjuryAction,
  recordInspectionAction,
  recordReturnToWorkAction,
  returnPpeAction,
  saveInvestigationAction,
  scheduleInspectionAction,
  startInvestigationAction,
  verifyCorrectiveActionAction,
} from "@/domains/safety/actions";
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
  ACTION_TYPE_OPTIONS,
  CONTROL_LEVELS,
  INJURY_TYPE_OPTIONS,
  INSPECTION_TYPE_OPTIONS,
  INVOLVEMENT_OPTIONS,
  PPE_RETURN_REASONS,
  PRIORITY_OPTIONS,
  RETURN_TO_WORK_STATUS_OPTIONS,
  RISK_RATING_OPTIONS,
  TREATMENT_OPTIONS,
} from "./format";

export interface Option {
  id: string;
  label: string;
}

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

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
        defaultValue={defaultValue ?? ""}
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

function EmployeeField({
  id,
  name,
  label,
  employees,
  defaultValue,
  placeholder,
  hint,
  errors,
  disabled,
}: {
  id: string;
  name: string;
  label: string;
  employees: Option[];
  defaultValue?: string;
  placeholder: string;
  hint?: string;
  errors?: string[];
  disabled?: boolean;
}) {
  return (
    <SelectField
      id={id}
      name={name}
      label={label}
      placeholder={placeholder}
      defaultValue={defaultValue}
      hint={hint}
      errors={errors}
      disabled={disabled}
      options={employees.map((employee) => ({
        value: employee.id,
        label: employee.label,
      }))}
    />
  );
}

// ---------------------------------------------------------------------------
// People involved
// ---------------------------------------------------------------------------

export function AddPersonDialog({
  incidentId,
  employees,
}: {
  incidentId: string;
  employees: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await addIncidentPersonAction(prev, formData);
      if (result.ok) {
        toast.success("Person recorded against this incident.");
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
        <Button variant="outline" size="sm">
          <UserPlus className="size-4" aria-hidden />
          Add someone involved
        </Button>
      }
      title="Record someone involved"
      description="Who was there, and in what capacity. This is the fact of involvement only — what happened to them medically is recorded separately and is not visible here."
      pending={pending}
      submitLabel="Add person"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="incident_id" value={incidentId} />
      <EmployeeField
        id="person-employee"
        name="employee_id"
        label="Employee"
        placeholder="Not an employee of this company"
        employees={employees}
        errors={failure?.fieldErrors?.employee_id}
        hint="Leave unset for a contractor, visitor or member of the public."
      />
      <TextField
        id="person-name"
        name="person_name"
        label="Name, if not an employee"
        maxLength={150}
        errors={failure?.fieldErrors?.person_name}
      />
      <TextField
        id="person-contractor"
        name="contractor_company"
        label="Contractor's company"
        maxLength={150}
        errors={failure?.fieldErrors?.contractor_company}
      />
      <SelectField
        id="person-involvement"
        name="involvement"
        label="Involvement"
        defaultValue="involved"
        options={INVOLVEMENT_OPTIONS}
        errors={failure?.fieldErrors?.involvement}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Injuries — medical data
// ---------------------------------------------------------------------------

export function RecordInjuryDialog({
  incidentId,
  employees,
}: {
  incidentId: string;
  employees: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await recordInjuryAction(prev, formData);
      if (result.ok) {
        toast.success("Injury recorded.");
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
        <Button variant="outline" size="sm">
          <HeartPulse className="size-4" aria-hidden />
          Record an injury
        </Button>
      }
      title="Record an injury"
      description="This is medical information about a named person. It is stored apart from the incident and is visible only to the person concerned and to holders of employees.read_medical — not to the wider safety team."
      pending={pending}
      submitLabel="Record injury"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="incident_id" value={incidentId} />
      <EmployeeField
        id="injury-employee"
        name="employee_id"
        label="Employee"
        placeholder="Not an employee of this company"
        employees={employees}
        errors={failure?.fieldErrors?.employee_id}
      />
      <TextField
        id="injury-person"
        name="person_name"
        label="Name, if not an employee"
        maxLength={150}
        errors={failure?.fieldErrors?.person_name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="injury-type"
          name="injury_type"
          label="Injury"
          defaultValue="cut"
          options={INJURY_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.injury_type}
        />
        <SelectField
          id="injury-treatment"
          name="treatment"
          label="Treatment"
          defaultValue="first_aid"
          options={TREATMENT_OPTIONS}
          errors={failure?.fieldErrors?.treatment}
        />
      </div>
      <TextField
        id="injury-body-part"
        name="body_part"
        label="Body part"
        maxLength={150}
        errors={failure?.fieldErrors?.body_part}
      />
      <TextAreaField
        id="injury-description"
        name="description"
        label="Description"
        rows={3}
        maxLength={2000}
        errors={failure?.fieldErrors?.description}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="injury-treated-by"
          name="treated_by"
          label="Treated by"
          maxLength={150}
          errors={failure?.fieldErrors?.treated_by}
        />
        <TextField
          id="injury-hospital"
          name="hospital_name"
          label="Hospital or clinic"
          maxLength={150}
          errors={failure?.fieldErrors?.hospital_name}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="injury-days-lost"
          name="days_lost"
          label="Days lost"
          type="number"
          min="0"
          step="1"
          hint="Working days the person has been away because of this."
          errors={failure?.fieldErrors?.days_lost}
        />
        <TextField
          id="injury-expected-return"
          name="expected_return_date"
          label="Expected return"
          type="date"
          errors={failure?.fieldErrors?.expected_return_date}
        />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="injury-restricted" name="restricted_duties" />
        <Label htmlFor="injury-restricted" className="font-normal">
          Back at work but on restricted duties
        </Label>
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Investigation
// ---------------------------------------------------------------------------

export function StartInvestigationButton({ incidentId }: { incidentId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startInvestigationAction(incidentId);
          if (result.ok) toast.success("Investigation opened.");
          else toast.error(result.message);
        })
      }
    >
      <Search className="size-4" aria-hidden />
      {pending ? "Opening…" : "Open an investigation"}
    </Button>
  );
}

export interface InvestigationDefaults {
  id: string;
  method: string | null;
  immediate_cause: string | null;
  root_cause: string | null;
  contributing_factors: string | null;
  system_failures: string | null;
  findings: string | null;
  completed_on: string | null;
}

export function InvestigationDialog({
  investigation,
}: {
  investigation: InvestigationDefaults;
}) {
  const [open, setOpen] = useState(false);
  const [complete, setComplete] = useState(investigation.completed_on !== null);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await saveInvestigationAction(prev, formData);
      if (result.ok) {
        toast.success("Investigation saved.");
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
        <Button variant="outline" size="sm">
          <ClipboardList className="size-4" aria-hidden />
          {investigation.completed_on ? "Edit the analysis" : "Record the analysis"}
        </Button>
      }
      title="Investigation"
      description="What let this happen. An investigation that ends at what a person did has stopped one step early — the system failures field is where the answer usually is."
      pending={pending}
      submitLabel={complete ? "Save and complete" : "Save"}
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="investigation_id" value={investigation.id} />
      <TextField
        id="inv-method"
        name="method"
        label="Method used"
        defaultValue={investigation.method ?? ""}
        placeholder="e.g. Five whys, fishbone, timeline reconstruction"
        maxLength={200}
        errors={failure?.fieldErrors?.method}
      />
      <TextAreaField
        id="inv-immediate"
        name="immediate_cause"
        label="Immediate cause"
        hint="The thing that happened in the moment."
        defaultValue={investigation.immediate_cause ?? ""}
        rows={2}
        maxLength={2000}
        errors={failure?.fieldErrors?.immediate_cause}
      />
      <TextAreaField
        id="inv-root"
        name="root_cause"
        label="Root cause"
        hint="Why that was possible at all."
        defaultValue={investigation.root_cause ?? ""}
        rows={3}
        maxLength={2000}
        errors={failure?.fieldErrors?.root_cause}
      />
      <TextAreaField
        id="inv-system"
        name="system_failures"
        label="System failures"
        hint="What in the way work is organised, resourced or supervised allowed this. Naming a person here is almost always the wrong answer."
        defaultValue={investigation.system_failures ?? ""}
        rows={3}
        maxLength={2000}
        errors={failure?.fieldErrors?.system_failures}
      />
      <TextAreaField
        id="inv-contributing"
        name="contributing_factors"
        label="Contributing factors"
        defaultValue={investigation.contributing_factors ?? ""}
        rows={2}
        maxLength={2000}
        errors={failure?.fieldErrors?.contributing_factors}
      />
      <TextAreaField
        id="inv-findings"
        name="findings"
        label="Findings"
        defaultValue={investigation.findings ?? ""}
        rows={3}
        maxLength={4000}
        errors={failure?.fieldErrors?.findings}
      />
      <div className="grid gap-2">
        <div className="flex items-center gap-2">
          <Checkbox
            id="inv-complete"
            checked={complete}
            onCheckedChange={(value) => setComplete(value === true)}
          />
          <Label htmlFor="inv-complete" className="font-normal">
            The investigation is complete
          </Label>
        </div>
        <input
          type="hidden"
          name="completed_on"
          value={complete ? (investigation.completed_on ?? todayIso()) : ""}
        />
        <FieldErrors errors={failure?.fieldErrors?.completed_on} />
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Corrective actions
// ---------------------------------------------------------------------------

export function CorrectiveActionDialog({
  companyId,
  incidentId,
  inspectionId,
  findingId,
  employees,
  ownEmployeeId,
  restrictOwnerToSelf = false,
  triggerLabel = "Raise a corrective action",
  triggerSize = "sm",
}: {
  companyId: string;
  incidentId?: string;
  inspectionId?: string;
  findingId?: string;
  employees: Option[];
  ownEmployeeId: string | null;
  restrictOwnerToSelf?: boolean;
  triggerLabel?: string;
  triggerSize?: "xs" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<string>("engineering");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ actionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createCorrectiveActionAction(prev, formData);
    if (result.ok) {
      toast.success("Corrective action raised.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const meaning = CONTROL_LEVELS.find((option) => option.value === level)?.meaning;
  const ownOnly = restrictOwnerToSelf && ownEmployeeId !== null;

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      wide
      trigger={
        <Button variant="outline" size={triggerSize}>
          <Plus className="size-4" aria-hidden />
          {triggerLabel}
        </Button>
      }
      title="Raise a corrective action"
      description="What will actually be done, who owns it, and by when. The control level says how strong the fix is."
      pending={pending}
      submitLabel="Raise action"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      {incidentId ? <input type="hidden" name="incident_id" value={incidentId} /> : null}
      {inspectionId ? (
        <input type="hidden" name="inspection_id" value={inspectionId} />
      ) : null}
      {findingId ? <input type="hidden" name="finding_id" value={findingId} /> : null}

      <TextAreaField
        id="ca-action"
        name="action"
        label="Action"
        required
        rows={3}
        maxLength={1000}
        placeholder="Specific enough that someone else could do it and know when it was done."
        errors={failure?.fieldErrors?.action}
      />

      <div className="grid gap-2">
        <Label htmlFor="ca-control">Control level</Label>
        <select
          id="ca-control"
          name="control_level"
          value={level}
          onChange={(event) => setLevel(event.target.value)}
          className={selectClass}
        >
          {CONTROL_LEVELS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.rank}. {option.label}
              {option.strength === "strong" ? " — strong" : ""}
              {option.strength === "moderate" ? " — weak" : ""}
              {option.strength === "weak" ? " — weakest" : ""}
            </option>
          ))}
        </select>
        {meaning ? <p className="text-xs text-muted-foreground">{meaning}</p> : null}
        <FieldErrors errors={failure?.fieldErrors?.control_level} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="ca-type"
          name="action_type"
          label="Type"
          defaultValue="corrective"
          options={ACTION_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.action_type}
        />
        <SelectField
          id="ca-priority"
          name="priority"
          label="Priority"
          defaultValue="medium"
          options={PRIORITY_OPTIONS}
          errors={failure?.fieldErrors?.priority}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {ownOnly ? (
          <div className="grid gap-2">
            <Label htmlFor="ca-owner-self">Owner</Label>
            <Input id="ca-owner-self" value="You" readOnly />
            <input type="hidden" name="owner_employee_id" value={ownEmployeeId ?? ""} />
            <p className="text-xs text-muted-foreground">
              Assigning safety work to someone else needs safety.investigate, so this
              action is raised against you.
            </p>
          </div>
        ) : (
          <EmployeeField
            id="ca-owner"
            name="owner_employee_id"
            label="Owner"
            placeholder="No owner yet"
            employees={employees}
            errors={failure?.fieldErrors?.owner_employee_id}
          />
        )}
        <TextField
          id="ca-due"
          name="due_date"
          label="Due"
          type="date"
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.due_date}
        />
      </div>
    </FormDialog>
  );
}

export function CompleteActionDialog({
  actionId,
  actionText,
}: {
  actionId: string;
  actionText: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <CheckCircle2 className="size-4" aria-hidden />
          Complete
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record this action as done</DialogTitle>
          <DialogDescription>{actionText}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`complete-note-${actionId}`}>
            What was done <span className="text-muted-foreground">(required)</span>
          </Label>
          <Textarea
            id={`complete-note-${actionId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Enough for someone else to check it."
          />
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              const trimmed = note.trim();
              if (trimmed.length < 5) {
                toast.error("Say briefly what was done.");
                return;
              }
              startTransition(async () => {
                const result = await completeCorrectiveActionAction(actionId, trimmed);
                if (result.ok) {
                  toast.success("Action recorded as done.");
                  setOpen(false);
                  setNote("");
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Saving…" : "Record as done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VerifyActionButton({ actionId }: { actionId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await verifyCorrectiveActionAction(actionId);
          if (result.ok) toast.success("Action verified.");
          else toast.error(result.message);
        })
      }
    >
      <ShieldCheck className="size-4" aria-hidden />
      {pending ? "Verifying…" : "Verify"}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Closing an incident
// ---------------------------------------------------------------------------

export function CloseIncidentDialog({
  incidentId,
  reference,
}: {
  incidentId: string;
  reference: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Lock className="size-4" aria-hidden />
          Close incident
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Close {reference}?</DialogTitle>
          <DialogDescription>
            Closing records that this incident is finished with. The database
            refuses to close an incident while any corrective action is still
            open, in progress or overdue — closing it then would lose them.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await closeIncidentAction(incidentId);
                if (result.ok) {
                  toast.success("Incident closed.");
                  setOpen(false);
                } else {
                  // Surfaced verbatim: the guard says how many actions remain.
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Closing…" : "Close incident"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Return to work
// ---------------------------------------------------------------------------

export function ReturnToWorkDialog({
  companyId,
  employeeId,
  employeeLabel,
  injuryId,
  incidentId,
  employees,
  defaultAbsenceStart,
}: {
  companyId: string;
  employeeId: string;
  employeeLabel: string;
  injuryId?: string;
  incidentId?: string;
  employees: Option[];
  defaultAbsenceStart: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await recordReturnToWorkAction(prev, formData);
      if (result.ok) {
        toast.success("Return-to-work plan recorded.");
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
        <Button variant="outline" size="xs">
          <ClipboardCheck className="size-4" aria-hidden />
          Return-to-work plan
        </Button>
      }
      title={`Return to work — ${employeeLabel}`}
      description="What the person can and cannot do yet, and what has been agreed to make the return possible. Their manager can read this because they have to act on it; the detail of the injury stays where it is."
      pending={pending}
      submitLabel="Record plan"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="employee_id" value={employeeId} />
      {injuryId ? <input type="hidden" name="injury_id" value={injuryId} /> : null}
      {incidentId ? <input type="hidden" name="incident_id" value={incidentId} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="rtw-start"
          name="absence_start"
          label="Absence started"
          type="date"
          required
          defaultValue={defaultAbsenceStart}
          errors={failure?.fieldErrors?.absence_start}
        />
        <TextField
          id="rtw-end"
          name="absence_end"
          label="Absence ended"
          type="date"
          errors={failure?.fieldErrors?.absence_end}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="rtw-interview"
          name="interview_held_on"
          label="Return-to-work interview held"
          type="date"
          errors={failure?.fieldErrors?.interview_held_on}
        />
        <EmployeeField
          id="rtw-interviewer"
          name="interviewer_employee_id"
          label="Interviewer"
          placeholder="Not recorded"
          employees={employees}
          errors={failure?.fieldErrors?.interviewer_employee_id}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="rtw-status"
          name="status"
          label="Status"
          defaultValue="planned"
          options={RETURN_TO_WORK_STATUS_OPTIONS}
          errors={failure?.fieldErrors?.status}
        />
        <SelectField
          id="rtw-fit"
          name="fit_for_full_duties"
          label="Fit for full duties"
          placeholder="Not yet assessed"
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          errors={failure?.fieldErrors?.fit_for_full_duties}
        />
      </div>
      <TextAreaField
        id="rtw-restrictions"
        name="restrictions"
        label="Restrictions"
        rows={2}
        maxLength={2000}
        placeholder="What the person should not do yet."
        errors={failure?.fieldErrors?.restrictions}
      />
      <TextAreaField
        id="rtw-adjustments"
        name="adjustments_agreed"
        label="Adjustments agreed"
        rows={2}
        maxLength={2000}
        placeholder="What is being changed so they can work safely."
        errors={failure?.fieldErrors?.adjustments_agreed}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="rtw-review"
          name="review_date"
          label="Review on"
          type="date"
          errors={failure?.fieldErrors?.review_date}
        />
      </div>
      <TextAreaField
        id="rtw-notes"
        name="notes"
        label="Notes"
        rows={2}
        maxLength={2000}
        errors={failure?.fieldErrors?.notes}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// PPE
// ---------------------------------------------------------------------------

export function IssuePpeDialog({
  companyId,
  employees,
  ppeTypes,
}: {
  companyId: string;
  employees: Option[];
  ppeTypes: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await issuePpeAction(prev, formData);
      if (result.ok) {
        toast.success("PPE issued.");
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
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Issue PPE
        </Button>
      }
      title="Issue PPE"
      description="The replacement date is set by the database from the item's replacement interval, so it is not asked for here."
      pending={pending}
      submitLabel="Issue"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <EmployeeField
        id="ppe-employee"
        name="employee_id"
        label="Employee"
        placeholder="Choose an employee"
        employees={employees}
        errors={failure?.fieldErrors?.employee_id}
      />
      <SelectField
        id="ppe-type"
        name="ppe_type_id"
        label="Item"
        placeholder="Choose an item"
        options={ppeTypes.map((type) => ({ value: type.id, label: type.label }))}
        errors={failure?.fieldErrors?.ppe_type_id}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="ppe-issued-on"
          name="issued_on"
          label="Issued on"
          type="date"
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.issued_on}
        />
        <TextField
          id="ppe-quantity"
          name="quantity"
          label="Quantity"
          type="number"
          min="1"
          step="1"
          defaultValue="1"
          errors={failure?.fieldErrors?.quantity}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="ppe-size"
          name="size"
          label="Size"
          maxLength={30}
          errors={failure?.fieldErrors?.size}
        />
        <TextField
          id="ppe-serial"
          name="serial_number"
          label="Serial number"
          maxLength={60}
          errors={failure?.fieldErrors?.serial_number}
        />
      </div>
      <TextField
        id="ppe-fit-test"
        name="fit_tested_on"
        label="Fit tested on"
        type="date"
        hint="Required for items the type marks as needing a fit test."
        errors={failure?.fieldErrors?.fit_tested_on}
      />
      <TextField
        id="ppe-note"
        name="note"
        label="Note"
        maxLength={500}
        errors={failure?.fieldErrors?.note}
      />
    </FormDialog>
  );
}

export function ReturnPpeDialog({
  issueId,
  itemLabel,
}: {
  issueId: string;
  itemLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await returnPpeAction(prev, formData);
      if (result.ok) {
        toast.success("PPE record updated.");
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
          <Undo2 className="size-4" aria-hidden />
          Return
        </Button>
      }
      title="Take this item back in"
      description={itemLabel}
      pending={pending}
      submitLabel="Save"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="issue_id" value={issueId} />
      <SelectField
        id={`ppe-return-outcome-${issueId}`}
        name="outcome"
        label="What happened to it"
        defaultValue="returned"
        options={PPE_RETURN_REASONS}
        errors={failure?.fieldErrors?.outcome}
      />
      <TextField
        id={`ppe-return-date-${issueId}`}
        name="returned_on"
        label="Date"
        type="date"
        defaultValue={todayIso()}
        errors={failure?.fieldErrors?.returned_on}
      />
      <TextField
        id={`ppe-return-condition-${issueId}`}
        name="condition_on_return"
        label="Condition"
        maxLength={300}
        errors={failure?.fieldErrors?.condition_on_return}
      />
    </FormDialog>
  );
}

export function AcknowledgePpeButton({
  issueId,
  itemLabel,
}: {
  issueId: string;
  itemLabel: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await acknowledgePpeIssueAction(issueId);
          if (result.ok) toast.success(`${itemLabel} confirmed as received.`);
          else toast.error(result.message);
        })
      }
    >
      <CheckCircle2 className="size-4" aria-hidden />
      {pending ? "Saving…" : "I have this"}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Inspections
// ---------------------------------------------------------------------------

export function ScheduleInspectionDialog({
  companyId,
  employees,
  branches,
  departments,
}: {
  companyId: string;
  employees: Option[];
  branches: Option[];
  departments: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ inspectionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await scheduleInspectionAction(prev, formData);
    if (result.ok) {
      toast.success("Inspection scheduled.");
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
          <Plus className="size-4" aria-hidden />
          Schedule an inspection
        </Button>
      }
      title="Schedule an inspection"
      description="Put it in the diary now; the findings are recorded once it has been carried out."
      pending={pending}
      submitLabel="Schedule"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="insp-type"
          name="inspection_type"
          label="Type"
          defaultValue="workplace"
          options={INSPECTION_TYPE_OPTIONS}
          errors={failure?.fieldErrors?.inspection_type}
        />
        <TextField
          id="insp-scheduled"
          name="scheduled_for"
          label="Scheduled for"
          type="date"
          required
          defaultValue={todayIso()}
          errors={failure?.fieldErrors?.scheduled_for}
        />
      </div>
      <TextField
        id="insp-area"
        name="area"
        label="Area"
        maxLength={200}
        placeholder="e.g. Avondale branch — loading bay"
        errors={failure?.fieldErrors?.area}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="insp-branch"
          name="branch_id"
          label="Branch"
          placeholder="Not branch-specific"
          options={branches.map((branch) => ({ value: branch.id, label: branch.label }))}
          errors={failure?.fieldErrors?.branch_id}
        />
        <SelectField
          id="insp-department"
          name="department_id"
          label="Department"
          placeholder="Not department-specific"
          options={departments.map((d) => ({ value: d.id, label: d.label }))}
          errors={failure?.fieldErrors?.department_id}
        />
      </div>
      <EmployeeField
        id="insp-inspector"
        name="inspector_employee_id"
        label="Inspector"
        placeholder="External or not yet decided"
        employees={employees}
        errors={failure?.fieldErrors?.inspector_employee_id}
      />
      <TextField
        id="insp-external"
        name="external_inspector"
        label="External inspector"
        maxLength={150}
        errors={failure?.fieldErrors?.external_inspector}
      />
    </FormDialog>
  );
}

export interface InspectionDefaults {
  id: string;
  reference: string;
  inspector_employee_id: string | null;
  external_inspector: string | null;
  score: number | null;
  max_score: number | null;
  summary: string | null;
  next_due_on: string | null;
  carried_out_on: string | null;
}

export function RecordInspectionDialog({
  inspection,
  employees,
}: {
  inspection: InspectionDefaults;
  employees: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await recordInspectionAction(prev, formData);
      if (result.ok) {
        toast.success("Inspection recorded.");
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
          <ClipboardCheck className="size-4" aria-hidden />
          {inspection.carried_out_on ? "Edit result" : "Record result"}
        </Button>
      }
      title={`Record ${inspection.reference}`}
      description="What was found overall. Individual findings are added separately so each one can carry its own risk rating and corrective action."
      pending={pending}
      submitLabel="Save"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="inspection_id" value={inspection.id} />
      <TextField
        id={`insp-done-${inspection.id}`}
        name="carried_out_on"
        label="Carried out on"
        type="date"
        required
        defaultValue={inspection.carried_out_on ?? todayIso()}
        errors={failure?.fieldErrors?.carried_out_on}
      />
      <EmployeeField
        id={`insp-done-by-${inspection.id}`}
        name="inspector_employee_id"
        label="Inspector"
        placeholder="External or not recorded"
        defaultValue={inspection.inspector_employee_id ?? ""}
        employees={employees}
        errors={failure?.fieldErrors?.inspector_employee_id}
      />
      <TextField
        id={`insp-ext-${inspection.id}`}
        name="external_inspector"
        label="External inspector"
        defaultValue={inspection.external_inspector ?? ""}
        maxLength={150}
        errors={failure?.fieldErrors?.external_inspector}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`insp-score-${inspection.id}`}
          name="score"
          label="Score"
          type="number"
          min="0"
          step="0.01"
          defaultValue={inspection.score === null ? "" : String(inspection.score)}
          errors={failure?.fieldErrors?.score}
        />
        <TextField
          id={`insp-max-${inspection.id}`}
          name="max_score"
          label="Out of"
          type="number"
          min="0"
          step="0.01"
          defaultValue={inspection.max_score === null ? "" : String(inspection.max_score)}
          errors={failure?.fieldErrors?.max_score}
        />
      </div>
      <TextAreaField
        id={`insp-summary-${inspection.id}`}
        name="summary"
        label="Summary"
        rows={3}
        maxLength={2000}
        defaultValue={inspection.summary ?? ""}
        errors={failure?.fieldErrors?.summary}
      />
      <TextField
        id={`insp-next-${inspection.id}`}
        name="next_due_on"
        label="Next due"
        type="date"
        defaultValue={inspection.next_due_on ?? ""}
        errors={failure?.fieldErrors?.next_due_on}
      />
    </FormDialog>
  );
}

export function AddFindingDialog({
  inspectionId,
  inspectionLabel,
}: {
  inspectionId: string;
  inspectionLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await addInspectionFindingAction(prev, formData);
      if (result.ok) {
        toast.success("Finding added.");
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
          <Plus className="size-4" aria-hidden />
          Add finding
        </Button>
      }
      title={`Add a finding to ${inspectionLabel}`}
      description="What was seen, where, and how serious it is if left alone."
      pending={pending}
      submitLabel="Add finding"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="inspection_id" value={inspectionId} />
      <TextAreaField
        id={`finding-text-${inspectionId}`}
        name="finding"
        label="Finding"
        required
        rows={3}
        maxLength={1000}
        errors={failure?.fieldErrors?.finding}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id={`finding-risk-${inspectionId}`}
          name="risk_rating"
          label="Risk rating"
          defaultValue="low"
          options={RISK_RATING_OPTIONS}
          errors={failure?.fieldErrors?.risk_rating}
        />
        <TextField
          id={`finding-location-${inspectionId}`}
          name="location"
          label="Location"
          maxLength={200}
          errors={failure?.fieldErrors?.location}
        />
      </div>
    </FormDialog>
  );
}
