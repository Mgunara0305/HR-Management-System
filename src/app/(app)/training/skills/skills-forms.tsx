"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  assessEmployeeSkillAction,
  createRoleSkillRequirementAction,
  createSkillAction,
  updateRoleSkillRequirementAction,
  updateSkillAction,
} from "@/domains/training/actions";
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
import { ASSESSMENT_METHOD_OPTIONS } from "../format";
import type { Option } from "../training-forms";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const today = () => new Date().toISOString().slice(0, 10);

export interface ScaleOption extends Option {
  /** Highest point on the scale, shown so a level is never guessed. */
  top: number | null;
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
// Skills catalogue
// ---------------------------------------------------------------------------

export interface SkillDefaults {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  category: string | null;
  rating_scale_id: string | null;
  is_certifiable: boolean;
  expires_after_months: number | null;
  is_archived: boolean;
}

export function SkillDialog({
  companyId,
  companyName,
  scales,
  skill,
}: {
  companyId: string;
  companyName: string;
  scales: ScaleOption[];
  skill?: SkillDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = skill !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = editing
      ? await updateSkillAction(prev, formData)
      : await createSkillAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Skill updated." : "Skill added to the catalogue.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `sk-${skill.id}` : "sk-new";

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
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            New skill
          </Button>
        )
      }
      title={editing ? `Edit ${skill.name}` : "New skill"}
      description="One catalogue, shared with the employee talent tab. A skill with no company belongs to the whole group; proficiency is expressed on whichever rating scale you choose."
      pending={pending}
      submitLabel={editing ? "Save skill" : "Add skill"}
      formAction={formAction}
      failure={failure}
    >
      {editing ? <input type="hidden" name="skill_id" value={skill.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {editing ? null : (
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-scope`}>Scope</Label>
            <select
              id={`${prefix}-scope`}
              name="company_id"
              defaultValue={companyId}
              className={selectClass}
            >
              <option value={companyId}>{companyName} only</option>
              <option value="">Group — every company</option>
            </select>
            <FieldErrors errors={failure?.fieldErrors?.company_id} />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-name`}>Name</Label>
          <Input
            id={`${prefix}-name`}
            name="name"
            required
            maxLength={150}
            defaultValue={skill?.name ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-code`}>Code</Label>
          <Input
            id={`${prefix}-code`}
            name="code"
            maxLength={30}
            defaultValue={skill?.code ?? ""}
            placeholder="Optional"
          />
          <FieldErrors errors={failure?.fieldErrors?.code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-category`}>Category</Label>
          <Input
            id={`${prefix}-category`}
            name="category"
            maxLength={60}
            defaultValue={skill?.category ?? ""}
            placeholder="e.g. technical, compliance"
          />
          <FieldErrors errors={failure?.fieldErrors?.category} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-scale`}>Rating scale</Label>
          <select
            id={`${prefix}-scale`}
            name="rating_scale_id"
            defaultValue={skill?.rating_scale_id ?? ""}
            className={selectClass}
          >
            <option value="">No scale — a plain number</option>
            {scales.map((scale) => (
              <option key={scale.id} value={scale.id}>
                {scale.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            The scale decides what a level means. Nothing in this system assumes
            a one-to-five range.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.rating_scale_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-expiry`}>Certificate valid for (months)</Label>
          <Input
            id={`${prefix}-expiry`}
            name="expires_after_months"
            type="number"
            step="1"
            min="1"
            defaultValue={skill?.expires_after_months ?? ""}
            placeholder="Leave empty if it does not expire"
          />
          <FieldErrors errors={failure?.fieldErrors?.expires_after_months} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-description`}>Description</Label>
          <Textarea
            id={`${prefix}-description`}
            name="description"
            rows={2}
            maxLength={500}
            defaultValue={skill?.description ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.description} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <CheckboxField
          id={`${prefix}-certifiable`}
          name="is_certifiable"
          label="Evidenced by a certificate"
          defaultChecked={skill?.is_certifiable ?? false}
        />
        {editing ? (
          <CheckboxField
            id={`${prefix}-archived`}
            name="is_archived"
            label="Archived"
            defaultChecked={skill.is_archived}
          />
        ) : null}
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Role skill requirements
// ---------------------------------------------------------------------------

export interface RequirementDefaults {
  id: string;
  skill_id: string;
  position_id: string | null;
  grade_id: string | null;
  department_id: string | null;
  required_level: number | string;
  is_mandatory: boolean;
}

export function RequirementDialog({
  companyId,
  skills,
  positions,
  grades,
  departments,
  requirement,
}: {
  companyId: string;
  skills: Option[];
  positions: Option[];
  grades: Option[];
  departments: Option[];
  requirement?: RequirementDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = requirement !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = editing
      ? await updateRoleSkillRequirementAction(prev, formData)
      : await createRoleSkillRequirementAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Requirement updated." : "Requirement added.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `rq-${requirement.id}` : "rq-new";

  if (skills.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled title="Add a skill first">
        <Plus className="size-4" aria-hidden />
        New requirement
      </Button>
    );
  }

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
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            New requirement
          </Button>
        )
      }
      title={editing ? "Edit requirement" : "New role skill requirement"}
      description="What a role needs, so a gap is the difference between two recorded facts rather than somebody's impression. Attach it to a position, a grade, or a department."
      pending={pending}
      submitLabel={editing ? "Save requirement" : "Add requirement"}
      formAction={formAction}
      failure={failure}
    >
      {editing ? (
        <input type="hidden" name="requirement_id" value={requirement.id} />
      ) : (
        <input type="hidden" name="company_id" value={companyId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-skill`}>Skill</Label>
          <select
            id={`${prefix}-skill`}
            name="skill_id"
            required
            defaultValue={requirement?.skill_id ?? ""}
            className={selectClass}
          >
            <option value="" disabled>
              Select a skill…
            </option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.skill_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-position`}>Position</Label>
          <select
            id={`${prefix}-position`}
            name="position_id"
            defaultValue={requirement?.position_id ?? ""}
            className={selectClass}
          >
            <option value="">Not by position</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {position.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.position_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-grade`}>Grade</Label>
          <select
            id={`${prefix}-grade`}
            name="grade_id"
            defaultValue={requirement?.grade_id ?? ""}
            className={selectClass}
          >
            <option value="">Not by grade</option>
            {grades.map((grade) => (
              <option key={grade.id} value={grade.id}>
                {grade.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.grade_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-department`}>Department</Label>
          <select
            id={`${prefix}-department`}
            name="department_id"
            defaultValue={requirement?.department_id ?? ""}
            className={selectClass}
          >
            <option value="">Not by department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.department_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-level`}>Required level</Label>
          <Input
            id={`${prefix}-level`}
            name="required_level"
            type="number"
            step="0.5"
            min="0"
            required
            defaultValue={requirement ? String(requirement.required_level) : ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.required_level} />
        </div>
      </div>
      <CheckboxField
        id={`${prefix}-mandatory`}
        name="is_mandatory"
        label="Mandatory — a gap here is a compliance problem, not a development goal"
        defaultChecked={requirement?.is_mandatory ?? true}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Assessing an employee's level
// ---------------------------------------------------------------------------

export interface AssessmentDefaults {
  employeeId?: string;
  employeeName?: string;
  skillId?: string;
  skillName?: string;
  currentLevel?: number | string | null;
  certificateNumber?: string | null;
  certifiedOn?: string | null;
  expiresOn?: string | null;
  yearsExperience?: number | string | null;
  scaleHint?: string | null;
}

export function AssessSkillDialog({
  employees,
  skills,
  defaults,
  triggerLabel = "Record assessment",
  compact = false,
}: {
  employees: Option[];
  skills: Option[];
  defaults?: AssessmentDefaults;
  triggerLabel?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await assessEmployeeSkillAction(prev, formData);
    if (result.ok) {
      toast.success("Assessment recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = `as-${defaults?.employeeId ?? "new"}-${defaults?.skillId ?? "any"}`;

  const fixedEmployee = Boolean(defaults?.employeeId);
  const fixedSkill = Boolean(defaults?.skillId);

  if (!fixedEmployee && employees.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled title="No employees visible to your account">
        {triggerLabel}
      </Button>
    );
  }

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button variant="outline" size={compact ? "xs" : "sm"}>
          {compact ? null : <Plus className="size-4" aria-hidden />}
          {triggerLabel}
        </Button>
      }
      title={
        fixedEmployee && fixedSkill
          ? `${defaults?.skillName ?? "Skill"} — ${defaults?.employeeName ?? "employee"}`
          : "Record a skill assessment"
      }
      description="One record per employee and skill: a re-assessment replaces the previous judgement rather than piling up. Say how it was assessed so the level can be challenged."
      pending={pending}
      submitLabel="Save assessment"
      formAction={formAction}
      failure={failure}
    >
      {fixedEmployee ? (
        <input type="hidden" name="employee_id" value={defaults?.employeeId} />
      ) : null}
      {fixedSkill ? <input type="hidden" name="skill_id" value={defaults?.skillId} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fixedEmployee ? null : (
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor={`${prefix}-employee`}>Employee</Label>
            <select
              id={`${prefix}-employee`}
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
        )}
        {fixedSkill ? null : (
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor={`${prefix}-skill`}>Skill</Label>
            <select
              id={`${prefix}-skill`}
              name="skill_id"
              required
              defaultValue=""
              className={selectClass}
            >
              <option value="" disabled>
                Select a skill…
              </option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.skill_id} />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-level`}>Level</Label>
          <Input
            id={`${prefix}-level`}
            name="current_level"
            type="number"
            step="0.5"
            min="0"
            required
            defaultValue={
              defaults?.currentLevel === null || defaults?.currentLevel === undefined
                ? ""
                : String(defaults.currentLevel)
            }
          />
          {defaults?.scaleHint ? (
            <p className="text-xs text-muted-foreground">{defaults.scaleHint}</p>
          ) : null}
          <FieldErrors errors={failure?.fieldErrors?.current_level} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-years`}>Years of experience</Label>
          <Input
            id={`${prefix}-years`}
            name="years_experience"
            type="number"
            step="0.5"
            min="0"
            defaultValue={
              defaults?.yearsExperience === null || defaults?.yearsExperience === undefined
                ? ""
                : String(defaults.yearsExperience)
            }
          />
          <FieldErrors errors={failure?.fieldErrors?.years_experience} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-method`}>How it was assessed</Label>
          <select
            id={`${prefix}-method`}
            name="assessment_method"
            defaultValue="manager"
            className={selectClass}
          >
            {ASSESSMENT_METHOD_OPTIONS.map((method) => (
              <option key={method.value} value={method.value}>
                {method.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.assessment_method} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-date`}>Assessed on</Label>
          <Input
            id={`${prefix}-date`}
            name="assessed_on"
            type="date"
            required
            defaultValue={today()}
          />
          <FieldErrors errors={failure?.fieldErrors?.assessed_on} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-cert`}>Certificate number</Label>
          <Input
            id={`${prefix}-cert`}
            name="certificate_number"
            maxLength={80}
            defaultValue={defaults?.certificateNumber ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.certificate_number} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-certified`}>Certified on</Label>
          <Input
            id={`${prefix}-certified`}
            name="certified_on"
            type="date"
            defaultValue={defaults?.certifiedOn ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.certified_on} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-expires`}>Expires on</Label>
          <Input
            id={`${prefix}-expires`}
            name="expires_on"
            type="date"
            defaultValue={defaults?.expiresOn ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.expires_on} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-evidence`}>Evidence</Label>
          <Textarea
            id={`${prefix}-evidence`}
            name="evidence_note"
            rows={2}
            maxLength={500}
            placeholder="What you saw, or the test and date…"
          />
          <FieldErrors errors={failure?.fieldErrors?.evidence_note} />
        </div>
      </div>
    </FormDialog>
  );
}
