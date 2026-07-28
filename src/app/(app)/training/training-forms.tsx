"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  addTrainingPlanItemAction,
  createTrainingBudgetAction,
  createTrainingCourseAction,
  createTrainingPlanAction,
  createTrainingProviderAction,
  decideTrainingPlanAction,
  linkCourseSkillAction,
  scheduleTrainingSessionAction,
  unlinkCourseSkillAction,
  updateTrainingBudgetAction,
  updateTrainingCourseAction,
  updateTrainingProviderAction,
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
import { DELIVERY_MODE_OPTIONS, PLAN_SOURCE_OPTIONS, formatLevel } from "./format";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export interface Option {
  id: string;
  label: string;
}

/**
 * A `datetime-local` value is a wall-clock time with no zone. Converting it
 * here — in the browser, where the user's zone is known — and posting the UTC
 * instant keeps the server out of a guess it cannot make correctly.
 */
function toUtcIso(local: string): string {
  if (!local) return "";
  const parsed = new Date(local);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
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

/** Trigger + dialog scaffold shared by every form on the training pages. */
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
// Providers
// ---------------------------------------------------------------------------

export interface ProviderDefaults {
  id: string;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_accredited: boolean;
  accreditation_body: string | null;
  notes: string | null;
  is_archived: boolean;
}

export function ProviderDialog({
  companyId,
  companyName,
  provider,
}: {
  companyId: string;
  companyName: string;
  provider?: ProviderDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = provider !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = editing
      ? await updateTrainingProviderAction(prev, formData)
      : await createTrainingProviderAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Provider updated." : "Provider added.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `tp-${provider.id}` : "tp-new";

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
            New provider
          </Button>
        )
      }
      title={editing ? `Edit ${provider.name}` : "New training provider"}
      description="Who delivers the training, and whether they are accredited. Accreditation matters where a certificate has to be recognised outside the business."
      pending={pending}
      submitLabel={editing ? "Save provider" : "Add provider"}
      formAction={formAction}
      failure={failure}
      wide
    >
      {editing ? <input type="hidden" name="provider_id" value={provider.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {editing ? null : (
          <ScopeField
            id={`${prefix}-scope`}
            companyId={companyId}
            companyName={companyName}
            failure={failure}
          />
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-name`}>Name</Label>
          <Input
            id={`${prefix}-name`}
            name="name"
            required
            maxLength={150}
            defaultValue={provider?.name ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-contact`}>Contact name</Label>
          <Input
            id={`${prefix}-contact`}
            name="contact_name"
            maxLength={120}
            defaultValue={provider?.contact_name ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.contact_name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-email`}>Contact email</Label>
          <Input
            id={`${prefix}-email`}
            name="contact_email"
            type="email"
            defaultValue={provider?.contact_email ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.contact_email} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-phone`}>Contact phone</Label>
          <Input
            id={`${prefix}-phone`}
            name="contact_phone"
            maxLength={40}
            defaultValue={provider?.contact_phone ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.contact_phone} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-body`}>Accreditation body</Label>
          <Input
            id={`${prefix}-body`}
            name="accreditation_body"
            maxLength={150}
            defaultValue={provider?.accreditation_body ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.accreditation_body} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-notes`}>Notes</Label>
          <Textarea
            id={`${prefix}-notes`}
            name="notes"
            rows={2}
            maxLength={500}
            defaultValue={provider?.notes ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.notes} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <CheckboxField
          id={`${prefix}-accredited`}
          name="is_accredited"
          label="Accredited"
          defaultChecked={provider?.is_accredited ?? false}
        />
        {editing ? (
          <CheckboxField
            id={`${prefix}-archived`}
            name="is_archived"
            label="Archived"
            defaultChecked={provider.is_archived}
          />
        ) : null}
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

export interface CourseDefaults {
  id: string;
  code: string;
  title: string;
  description: string | null;
  provider_id: string | null;
  delivery_mode: string;
  duration_hours: number | string | null;
  cost_per_participant: number | string | null;
  currency_code: string | null;
  is_certifiable: boolean;
  certificate_valid_months: number | null;
  is_mandatory: boolean;
  is_archived: boolean;
}

export function CourseDialog({
  companyId,
  companyName,
  defaultCurrency,
  providers,
  course,
}: {
  companyId: string;
  companyName: string;
  defaultCurrency: string;
  providers: Option[];
  course?: CourseDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = course !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = editing
      ? await updateTrainingCourseAction(prev, formData)
      : await createTrainingCourseAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Course updated." : "Course added.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `tc-${course.id}` : "tc-new";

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
            New course
          </Button>
        )
      }
      title={editing ? `Edit ${course.code}` : "New course"}
      description="A course is the thing that can be delivered. Sessions are individual deliveries of it, each with their own dates and places."
      pending={pending}
      submitLabel={editing ? "Save course" : "Add course"}
      formAction={formAction}
      failure={failure}
      wide
    >
      {editing ? <input type="hidden" name="course_id" value={course.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {editing ? null : (
          <>
            <ScopeField
              id={`${prefix}-scope`}
              companyId={companyId}
              companyName={companyName}
              failure={failure}
            />
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-code`}>Code</Label>
              <Input
                id={`${prefix}-code`}
                name="code"
                required
                maxLength={30}
                placeholder="e.g. STK-101"
              />
              <FieldErrors errors={failure?.fieldErrors?.code} />
            </div>
          </>
        )}
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-title`}>Title</Label>
          <Input
            id={`${prefix}-title`}
            name="title"
            required
            maxLength={200}
            defaultValue={course?.title ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.title} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-description`}>Description</Label>
          <Textarea
            id={`${prefix}-description`}
            name="description"
            rows={2}
            maxLength={1000}
            defaultValue={course?.description ?? ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.description} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-provider`}>Provider</Label>
          <select
            id={`${prefix}-provider`}
            name="provider_id"
            className={selectClass}
            defaultValue={course?.provider_id ?? ""}
          >
            <option value="">Delivered in-house</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.provider_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-mode`}>Delivery mode</Label>
          <select
            id={`${prefix}-mode`}
            name="delivery_mode"
            className={selectClass}
            defaultValue={course?.delivery_mode ?? "classroom"}
          >
            {DELIVERY_MODE_OPTIONS.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.delivery_mode} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-hours`}>Duration (hours)</Label>
          <Input
            id={`${prefix}-hours`}
            name="duration_hours"
            type="number"
            step="0.5"
            min="0"
            defaultValue={course?.duration_hours == null ? "" : String(course.duration_hours)}
          />
          <FieldErrors errors={failure?.fieldErrors?.duration_hours} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-cost`}>Cost per participant</Label>
          <Input
            id={`${prefix}-cost`}
            name="cost_per_participant"
            type="number"
            step="0.01"
            min="0"
            defaultValue={
              course?.cost_per_participant == null ? "" : String(course.cost_per_participant)
            }
          />
          <FieldErrors errors={failure?.fieldErrors?.cost_per_participant} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-currency`}>Currency</Label>
          <Input
            id={`${prefix}-currency`}
            name="currency_code"
            maxLength={3}
            defaultValue={course?.currency_code ?? defaultCurrency}
          />
          <FieldErrors errors={failure?.fieldErrors?.currency_code} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-validity`}>Certificate valid for (months)</Label>
          <Input
            id={`${prefix}-validity`}
            name="certificate_valid_months"
            type="number"
            step="1"
            min="1"
            defaultValue={course?.certificate_valid_months ?? ""}
            placeholder="Leave empty if it does not expire"
          />
          <FieldErrors errors={failure?.fieldErrors?.certificate_valid_months} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <CheckboxField
          id={`${prefix}-certifiable`}
          name="is_certifiable"
          label="Leads to a certificate"
          defaultChecked={course?.is_certifiable ?? false}
        />
        <CheckboxField
          id={`${prefix}-mandatory`}
          name="is_mandatory"
          label="Mandatory"
          defaultChecked={course?.is_mandatory ?? false}
        />
        {editing ? (
          <CheckboxField
            id={`${prefix}-archived`}
            name="is_archived"
            label="Archived"
            defaultChecked={course.is_archived}
          />
        ) : null}
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Course ⇄ skill links
// ---------------------------------------------------------------------------

export interface CourseSkillLink {
  id: string;
  skillId: string;
  skillName: string;
  targetLevel: number | string | null;
}

/**
 * The skills a course evidences, and the level a pass takes the employee to.
 * These links are what let a recorded pass raise the skills matrix by trigger.
 */
export function ManageCourseSkillsDialog({
  courseId,
  courseLabel,
  skills,
  links,
}: {
  courseId: string;
  courseLabel: string;
  skills: Option[];
  links: CourseSkillLink[];
}) {
  const [open, setOpen] = useState(false);
  const [removing, startRemoving] = useTransition();
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await linkCourseSkillAction(prev, formData);
    if (result.ok) toast.success("Skill linked to the course.");
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Skills ({links.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Skills taught — {courseLabel}</DialogTitle>
          <DialogDescription>
            A pass on this course raises the employee to the target level for
            each skill below. Without a link, a pass records the result and
            nothing else.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Skill</th>
                <th className="px-3 py-2 text-right">Target level</th>
                <th className="w-12 px-3 py-2 text-right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {links.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                    No skills linked yet.
                  </td>
                </tr>
              ) : (
                links.map((link) => (
                  <tr key={link.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2">{link.skillName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatLevel(link.targetLevel)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${link.skillName}`}
                        disabled={removing}
                        onClick={() =>
                          startRemoving(async () => {
                            const result = await unlinkCourseSkillAction(link.id);
                            if (result.ok) toast.success("Skill unlinked.");
                            else toast.error(result.message);
                          })
                        }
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

        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="course_id" value={courseId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
            <div className="grid gap-2">
              <Label htmlFor={`cs-skill-${courseId}`}>Skill</Label>
              <select
                id={`cs-skill-${courseId}`}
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
            <div className="grid gap-2">
              <Label htmlFor={`cs-level-${courseId}`}>Target level</Label>
              <Input
                id={`cs-level-${courseId}`}
                name="target_level"
                type="number"
                step="0.5"
                min="0"
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.target_level} />
            </div>
            <Button type="submit" disabled={pending || skills.length === 0}>
              {pending ? "Linking…" : "Link skill"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export function ScheduleSessionDialog({
  companyId,
  courses,
  providers,
  budgets,
  defaultCurrency,
}: {
  companyId: string;
  courses: Option[];
  providers: Option[];
  budgets: Option[];
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [startsLocal, setStartsLocal] = useState("");
  const [endsLocal, setEndsLocal] = useState("");
  const [state, formAction, pending] = useActionState<
    ActionResult<{ sessionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await scheduleTrainingSessionAction(prev, formData);
    if (result.ok) {
      toast.success("Session scheduled.");
      setOpen(false);
      setStartsLocal("");
      setEndsLocal("");
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  if (courses.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled title="Add a course first">
        <Plus className="size-4" aria-hidden />
        Schedule session
      </Button>
    );
  }

  return (
    <FormDialog
      open={open}
      setOpen={setOpen}
      trigger={
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Schedule session
        </Button>
      }
      title="Schedule a session"
      description="One delivery of a course, with its own dates, places, and cost. Times are entered in your own timezone and stored as an exact instant."
      pending={pending}
      submitLabel="Schedule session"
      formAction={formAction}
      failure={failure}
      wide
    >
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="starts_at" value={toUtcIso(startsLocal)} />
      <input type="hidden" name="ends_at" value={toUtcIso(endsLocal)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="ts-course">Course</Label>
          <select
            id="ts-course"
            name="course_id"
            required
            defaultValue=""
            className={selectClass}
          >
            <option value="" disabled>
              Select a course…
            </option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.course_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-starts">Starts</Label>
          <Input
            id="ts-starts"
            type="datetime-local"
            required
            value={startsLocal}
            onChange={(event) => setStartsLocal(event.target.value)}
          />
          <FieldErrors errors={failure?.fieldErrors?.starts_at} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-ends">Ends</Label>
          <Input
            id="ts-ends"
            type="datetime-local"
            value={endsLocal}
            onChange={(event) => setEndsLocal(event.target.value)}
          />
          <FieldErrors errors={failure?.fieldErrors?.ends_at} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-reference">Reference</Label>
          <Input
            id="ts-reference"
            name="reference"
            maxLength={60}
            placeholder="e.g. TRN-2026-002"
          />
          <FieldErrors errors={failure?.fieldErrors?.reference} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-places">Places</Label>
          <Input
            id="ts-places"
            name="max_participants"
            type="number"
            step="1"
            min="1"
            placeholder="Leave empty for no limit"
          />
          <p className="text-xs text-muted-foreground">
            Once set, the database refuses an enrolment past this number.
          </p>
          <FieldErrors errors={failure?.fieldErrors?.max_participants} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-location">Location</Label>
          <Input id="ts-location" name="location" maxLength={200} />
          <FieldErrors errors={failure?.fieldErrors?.location} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-trainer">Trainer</Label>
          <Input id="ts-trainer" name="trainer_name" maxLength={150} />
          <FieldErrors errors={failure?.fieldErrors?.trainer_name} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-provider">Provider</Label>
          <select id="ts-provider" name="provider_id" defaultValue="" className={selectClass}>
            <option value="">Delivered in-house</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.provider_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-budget">Budget</Label>
          <select id="ts-budget" name="budget_id" defaultValue="" className={selectClass}>
            <option value="">Not charged to a budget</option>
            {budgets.map((budget) => (
              <option key={budget.id} value={budget.id}>
                {budget.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.budget_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-cost">Total cost</Label>
          <Input id="ts-cost" name="cost_total" type="number" step="0.01" min="0" />
          <FieldErrors errors={failure?.fieldErrors?.cost_total} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ts-currency">Currency</Label>
          <Input
            id="ts-currency"
            name="currency_code"
            maxLength={3}
            defaultValue={defaultCurrency}
          />
          <FieldErrors errors={failure?.fieldErrors?.currency_code} />
        </div>
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------

export interface BudgetDefaults {
  id: string;
  label: string;
  budget_amount: number | string;
  committed_amount: number | string;
  spent_amount: number | string;
  notes: string | null;
}

export function BudgetDialog({
  companyId,
  departments,
  defaultCurrency,
  budget,
}: {
  companyId: string;
  departments: Option[];
  defaultCurrency: string;
  budget?: BudgetDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = budget !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = editing
      ? await updateTrainingBudgetAction(prev, formData)
      : await createTrainingBudgetAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Budget updated." : "Budget created.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `tb-${budget.id}` : "tb-new";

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
            New budget
          </Button>
        )
      }
      title={editing ? `Edit budget — ${budget.label}` : "New training budget"}
      description={
        editing
          ? "Committed is money promised to booked sessions; spent is money already paid. Both are kept by hand — nothing here derives them from session costs."
          : "One budget per department per financial year. A budget with no department is the company-wide pot."
      }
      pending={pending}
      submitLabel={editing ? "Save budget" : "Create budget"}
      formAction={formAction}
      failure={failure}
    >
      {editing ? (
        <input type="hidden" name="budget_id" value={budget.id} />
      ) : (
        <input type="hidden" name="company_id" value={companyId} />
      )}
      {editing ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-department`}>Department</Label>
            <select
              id={`${prefix}-department`}
              name="department_id"
              defaultValue=""
              className={selectClass}
            >
              <option value="">Company-wide</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.department_id} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-year`}>Financial year</Label>
            <Input
              id={`${prefix}-year`}
              name="financial_year"
              type="number"
              step="1"
              min="2000"
              max="2100"
              required
              defaultValue={new Date().getFullYear()}
            />
            <FieldErrors errors={failure?.fieldErrors?.financial_year} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-currency`}>Currency</Label>
            <Input
              id={`${prefix}-currency`}
              name="currency_code"
              required
              maxLength={3}
              defaultValue={defaultCurrency}
            />
            <FieldErrors errors={failure?.fieldErrors?.currency_code} />
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor={`${prefix}-amount`}>Budget</Label>
          <Input
            id={`${prefix}-amount`}
            name="budget_amount"
            type="number"
            step="0.01"
            min="0"
            required
            defaultValue={budget ? String(budget.budget_amount) : ""}
          />
          <FieldErrors errors={failure?.fieldErrors?.budget_amount} />
        </div>
        {editing ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-committed`}>Committed</Label>
              <Input
                id={`${prefix}-committed`}
                name="committed_amount"
                type="number"
                step="0.01"
                min="0"
                required
                defaultValue={String(budget.committed_amount)}
              />
              <FieldErrors errors={failure?.fieldErrors?.committed_amount} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-spent`}>Spent</Label>
              <Input
                id={`${prefix}-spent`}
                name="spent_amount"
                type="number"
                step="0.01"
                min="0"
                required
                defaultValue={String(budget.spent_amount)}
              />
              <FieldErrors errors={failure?.fieldErrors?.spent_amount} />
            </div>
          </>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-notes`}>Notes</Label>
        <Textarea
          id={`${prefix}-notes`}
          name="notes"
          rows={2}
          maxLength={300}
          defaultValue={budget?.notes ?? ""}
        />
        <FieldErrors errors={failure?.fieldErrors?.notes} />
      </div>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Training plans
// ---------------------------------------------------------------------------

export function NewPlanDialog({
  companyId,
  employees,
  departments,
  defaultCurrency,
}: {
  companyId: string;
  employees: Option[];
  departments: Option[];
  defaultCurrency: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ planId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createTrainingPlanAction(prev, formData);
    if (result.ok) {
      toast.success("Training plan created.");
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
          New plan
        </Button>
      }
      title="New training plan"
      description="What development is intended, for whom, and why. Items are added once the plan exists; approval comes after that."
      pending={pending}
      submitLabel="Create plan"
      formAction={formAction}
      failure={failure}
      wide
    >
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="tp-title">Title</Label>
          <Input id="tp-title" name="title" required maxLength={200} />
          <FieldErrors errors={failure?.fieldErrors?.title} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tp-employee">Employee</Label>
          <select id="tp-employee" name="employee_id" defaultValue="" className={selectClass}>
            <option value="">No individual — a group plan</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.employee_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tp-department">Department</Label>
          <select
            id="tp-department"
            name="department_id"
            defaultValue=""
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
          <Label htmlFor="tp-source">Source</Label>
          <select
            id="tp-source"
            name="source"
            defaultValue="gap_analysis"
            className={selectClass}
          >
            {PLAN_SOURCE_OPTIONS.map((source) => (
              <option key={source.value} value={source.value}>
                {source.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.source} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tp-year">Financial year</Label>
          <Input
            id="tp-year"
            name="financial_year"
            type="number"
            step="1"
            min="2000"
            max="2100"
            required
            defaultValue={new Date().getFullYear()}
          />
          <FieldErrors errors={failure?.fieldErrors?.financial_year} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tp-cost">Estimated cost</Label>
          <Input id="tp-cost" name="estimated_cost" type="number" step="0.01" min="0" />
          <FieldErrors errors={failure?.fieldErrors?.estimated_cost} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tp-currency">Currency</Label>
          <Input
            id="tp-currency"
            name="currency_code"
            maxLength={3}
            defaultValue={defaultCurrency}
          />
          <FieldErrors errors={failure?.fieldErrors?.currency_code} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="tp-rationale">Rationale</Label>
          <Textarea
            id="tp-rationale"
            name="rationale"
            rows={3}
            maxLength={1000}
            placeholder="What gap or requirement this plan answers…"
          />
          <FieldErrors errors={failure?.fieldErrors?.rationale} />
        </div>
      </div>
    </FormDialog>
  );
}

export function AddPlanItemDialog({
  planId,
  planTitle,
  courses,
  skills,
}: {
  planId: string;
  planTitle: string;
  courses: Option[];
  skills: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addTrainingPlanItemAction(prev, formData);
    if (result.ok) {
      toast.success("Item added to the plan.");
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
        <Button variant="outline" size="xs">
          Add item
        </Button>
      }
      title={`Add an item — ${planTitle}`}
      description="Choose a course, a skill, or describe the development another way. Priority orders the work when the budget will not stretch to everything."
      pending={pending}
      submitLabel="Add item"
      formAction={formAction}
      failure={failure}
      wide
    >
      <input type="hidden" name="plan_id" value={planId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`pi-course-${planId}`}>Course</Label>
          <select
            id={`pi-course-${planId}`}
            name="course_id"
            defaultValue=""
            className={selectClass}
          >
            <option value="">No specific course</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.course_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`pi-skill-${planId}`}>Skill</Label>
          <select
            id={`pi-skill-${planId}`}
            name="skill_id"
            defaultValue=""
            className={selectClass}
          >
            <option value="">No specific skill</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={failure?.fieldErrors?.skill_id} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`pi-priority-${planId}`}>Priority</Label>
          <select
            id={`pi-priority-${planId}`}
            name="priority"
            defaultValue="medium"
            className={selectClass}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <FieldErrors errors={failure?.fieldErrors?.priority} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`pi-quarter-${planId}`}>Target quarter</Label>
          <Input
            id={`pi-quarter-${planId}`}
            name="target_quarter"
            maxLength={10}
            placeholder="e.g. Q3"
          />
          <FieldErrors errors={failure?.fieldErrors?.target_quarter} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`pi-cost-${planId}`}>Estimated cost</Label>
          <Input
            id={`pi-cost-${planId}`}
            name="estimated_cost"
            type="number"
            step="0.01"
            min="0"
          />
          <FieldErrors errors={failure?.fieldErrors?.estimated_cost} />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`pi-description-${planId}`}>Description</Label>
          <Textarea
            id={`pi-description-${planId}`}
            name="description"
            rows={2}
            maxLength={300}
          />
          <FieldErrors errors={failure?.fieldErrors?.description} />
        </div>
      </div>
    </FormDialog>
  );
}

/** Approve or reject a plan. Rejection carries a reason the employee can read. */
export function PlanDecisionButtons({
  planId,
  planTitle,
}: {
  planId: string;
  planTitle: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="xs"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await decideTrainingPlanAction(planId, "approve");
            if (result.ok) toast.success("Plan approved.");
            else toast.error(result.message);
          })
        }
      >
        {pending ? "Working…" : "Approve"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="xs">
            Reject
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reject {planTitle}?</DialogTitle>
            <DialogDescription>
              The reason is stored on the plan and shown to whoever raised it.
              Development declined without an explanation is not a decision
              anyone can act on.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`plan-reject-${planId}`}>
              Reason{" "}
              <span className="text-muted-foreground">
                (required, at least 10 characters)
              </span>
            </Label>
            <Textarea
              id={`plan-reject-${planId}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                const trimmed = reason.trim();
                if (trimmed.length < 10) {
                  toast.error("Give a reason of at least 10 characters.");
                  return;
                }
                startTransition(async () => {
                  const result = await decideTrainingPlanAction(planId, "reject", trimmed);
                  if (result.ok) {
                    toast.success("Plan rejected.");
                    setOpen(false);
                    setReason("");
                  } else {
                    toast.error(result.message);
                  }
                });
              }}
            >
              {pending ? "Working…" : "Reject plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
