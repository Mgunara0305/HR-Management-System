"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  createCareerPathAction,
  createCriticalRoleAction,
  recordRetentionAssessmentAction,
  updateCriticalRoleAction,
} from "@/domains/succession/actions";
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
  CRITICALITY_OPTIONS,
  IMPACT_OPTIONS,
  VACANCY_RISK_OPTIONS,
} from "./format";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const today = () => new Date().toISOString().slice(0, 10);

export interface Option {
  id: string;
  label: string;
}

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
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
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
// Critical roles
// ---------------------------------------------------------------------------

export interface CriticalRoleDefaults {
  id: string;
  title: string;
  position_id: string | null;
  employee_id: string | null;
  department_id: string | null;
  criticality: string;
  reason: string | null;
  impact_if_vacant: string | null;
  vacancy_risk: string;
  minimum_successors: number;
  review_due: string | null;
  is_archived: boolean;
}

export function CriticalRoleDialog({
  companyId,
  positions,
  employees,
  departments,
  role,
}: {
  companyId: string;
  positions: Option[];
  employees: Option[];
  departments: Option[];
  role?: CriticalRoleDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = role !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    // Creating returns the new id; the dialog does not need it, so both paths
    // collapse to the same plain result shape.
    const result = editing
      ? await updateCriticalRoleAction(prev, formData)
      : await createCriticalRoleAction(undefined, formData);
    if (!result.ok) return result;
    toast.success(editing ? "Critical role updated." : "Critical role recorded.");
    setOpen(false);
    return { ok: true, data: undefined };
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `cr-${role.id}` : "cr-new";

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        editing ? (
          <Button variant="outline" size="xs">
            <Pencil className="size-3" aria-hidden />
            Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="size-4" aria-hidden />
            New critical role
          </Button>
        )
      }
      title={editing ? `Edit ${role.title}` : "New critical role"}
      description="A role the business cannot afford to leave uncovered. Say why it is critical and what would actually happen if it fell vacant — the minimum successors figure is only meaningful next to that."
      pending={pending}
      submitLabel={editing ? "Save role" : "Record role"}
      formAction={formAction}
      failure={failure}
    >
      {editing ? (
        <input type="hidden" name="critical_role_id" value={role.id} />
      ) : (
        <input type="hidden" name="company_id" value={companyId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-title`}>Role title</Label>
          <Input
            id={`${prefix}-title`}
            name="title"
            required
            maxLength={150}
            defaultValue={role?.title ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.title} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-position`}>Position</Label>
          <select
            id={`${prefix}-position`}
            name="position_id"
            defaultValue={role?.position_id ?? ""}
            className={selectClass}
          >
            <option value="">Not linked to a position</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {position.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.position_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-employee`}>Current holder</Label>
          <select
            id={`${prefix}-employee`}
            name="employee_id"
            defaultValue={role?.employee_id ?? ""}
            className={selectClass}
          >
            <option value="">Vacant or not recorded</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.employee_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-department`}>Department</Label>
          <select
            id={`${prefix}-department`}
            name="department_id"
            defaultValue={role?.department_id ?? ""}
            className={selectClass}
          >
            <option value="">Not department-specific</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.department_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-criticality`}>Criticality</Label>
          <select
            id={`${prefix}-criticality`}
            name="criticality"
            defaultValue={role?.criticality ?? "high"}
            className={selectClass}
          >
            {CRITICALITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.criticality} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-risk`}>Vacancy risk</Label>
          <select
            id={`${prefix}-risk`}
            name="vacancy_risk"
            defaultValue={role?.vacancy_risk ?? "low"}
            className={selectClass}
          >
            {VACANCY_RISK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.vacancy_risk} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-minimum`}>Minimum successors</Label>
          <Input
            id={`${prefix}-minimum`}
            name="minimum_successors"
            type="number"
            step="1"
            min="0"
            max="20"
            required
            defaultValue={role?.minimum_successors ?? 2}
          />
          <FieldErrors errors={failure?.fieldErrors?.minimum_successors} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-review`}>Review due</Label>
          <Input
            id={`${prefix}-review`}
            name="review_due"
            type="date"
            defaultValue={role?.review_due ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.review_due} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-reason`}>Why this role is critical</Label>
          <Textarea
            id={`${prefix}-reason`}
            name="reason"
            rows={2}
            maxLength={1000}
            defaultValue={role?.reason ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.reason} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-impact`}>What would happen if it fell vacant</Label>
          <Textarea
            id={`${prefix}-impact`}
            name="impact_if_vacant"
            rows={2}
            maxLength={1000}
            defaultValue={role?.impact_if_vacant ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.impact_if_vacant} />
        </div>
      </div>
      {editing ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${prefix}-archived`}
            name="is_archived"
            defaultChecked={role.is_archived}
          />
          <Label htmlFor={`${prefix}-archived`} className="font-normal">
            Archived — no longer treated as critical
          </Label>
        </div>
      ) : null}
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Career paths
// ---------------------------------------------------------------------------

export function CareerPathDialog({
  companyId,
  positions,
  grades,
}: {
  companyId: string;
  positions: Option[];
  grades: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createCareerPathAction(prev, formData);
    if (result.ok) {
      toast.success("Career path recorded.");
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
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          New career path
        </Button>
      }
      title="New career path"
      description="A recorded route from one role to another, with what it takes to travel it. Career paths are restricted to succession holders; an employee records their own interest against a target position."
      pending={pending}
      submitLabel="Record path"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="cp-name">Name</Label>
          <Input
            id="cp-name"
            name="name"
            required
            maxLength={150}
            placeholder="e.g. Cashier to HR Officer"
          />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cp-from-position">From position</Label>
          <select id="cp-from-position" name="from_position_id" defaultValue="" className={selectClass}>
            <option value="">Any position</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {position.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.from_position_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cp-to-position">To position</Label>
          <select id="cp-to-position" name="to_position_id" defaultValue="" className={selectClass}>
            <option value="">Not by position</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {position.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.to_position_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cp-from-grade">From grade</Label>
          <select id="cp-from-grade" name="from_grade_id" defaultValue="" className={selectClass}>
            <option value="">Any grade</option>
            {grades.map((grade) => (
              <option key={grade.id} value={grade.id}>
                {grade.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.from_grade_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cp-to-grade">To grade</Label>
          <select id="cp-to-grade" name="to_grade_id" defaultValue="" className={selectClass}>
            <option value="">Not by grade</option>
            {grades.map((grade) => (
              <option key={grade.id} value={grade.id}>
                {grade.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.to_grade_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cp-years">Typical years</Label>
          <Input id="cp-years" name="typical_years" type="number" step="0.5" min="0" max="60" />
          <FieldErrors errors={failure?.fieldErrors?.typical_years} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="cp-description">Description</Label>
          <Textarea id="cp-description" name="description" rows={2} maxLength={1000} />
          <FieldErrors errors={failure?.fieldErrors?.description} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="cp-requirements">What it takes</Label>
          <Textarea
            id="cp-requirements"
            name="requirements"
            rows={3}
            maxLength={1000}
            placeholder="Qualifications, service, sustained performance…"
          />
          <FieldErrors errors={failure?.fieldErrors?.requirements} />
        </div>
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Retention assessments
// ---------------------------------------------------------------------------

/**
 * A retention judgement, recorded by a person with the reasoning attached.
 * There is deliberately no score, no model, and nothing derived from other
 * data: a label calling somebody a flight risk without a stated basis is not
 * something they could ever challenge.
 */
export function RetentionAssessmentDialog({
  companyId,
  employees,
}: {
  companyId: string;
  employees: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [reasoning, setReasoning] = useState("");
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordRetentionAssessmentAction(prev, formData);
    if (result.ok) {
      toast.success("Retention assessment recorded.");
      setOpen(false);
      setReasoning("");
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  if (employees.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled title="No employees visible to your account">
        <Plus className="size-4" aria-hidden />
        Record assessment
      </Button>
    );
  }

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Record assessment
        </Button>
      }
      title="Record a retention assessment"
      description="Your judgement about the risk of losing this person, and what it would cost the business. The reasoning is mandatory and is the only thing that makes the level meaningful."
      pending={pending}
      submitLabel="Record assessment"
      formAction={formAction}
      failure={failure}
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="ra-employee">Employee</Label>
          <select
            id="ra-employee"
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
                {employee.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.employee_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ra-risk">Risk of leaving</Label>
          <select id="ra-risk" name="risk_level" defaultValue="medium" className={selectClass}>
            {VACANCY_RISK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.risk_level} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ra-impact">Impact if they left</Label>
          <select
            id="ra-impact"
            name="impact_level"
            defaultValue="medium"
            className={selectClass}
          >
            {IMPACT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.impact_level} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ra-date">Assessed on</Label>
          <Input id="ra-date" name="assessed_on" type="date" required defaultValue={today()} />
          <FieldErrors errors={failure?.fieldErrors?.assessed_on} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ra-review">Review due</Label>
          <Input id="ra-review" name="review_due" type="date" />
          <FieldErrors errors={failure?.fieldErrors?.review_due} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="ra-reasoning">
            Reasoning{" "}
            <span className="text-muted-foreground">
              (required, at least 10 characters)
            </span>
          </Label>
          <Textarea
            id="ra-reasoning"
            name="reasoning"
            rows={4}
            required
            minLength={10}
            maxLength={2000}
            value={reasoning}
            onChange={(event) => setReasoning(event.target.value)}
            placeholder="What you have actually observed or been told, and when…"
          />
          <p className="text-xs text-muted-foreground">
            {reasoning.trim().length} characters. This is a judgement about a
            named person — write only what you would be prepared to explain to
            them.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.reasoning} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="ra-actions">Retention actions</Label>
          <Textarea
            id="ra-actions"
            name="retention_actions"
            rows={3}
            maxLength={2000}
            placeholder="What is being done about it, and by whom…"
          />
          <FieldErrors errors={failure?.fieldErrors?.retention_actions} />
        </div>
      </div>
    </FormDialog>
  );
}
