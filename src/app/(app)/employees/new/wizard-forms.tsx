"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { AlertTriangle, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import type {
  DependantRow,
  BeneficiaryRow,
  DocumentCategoryRow,
  EmployeeAssignmentRow,
  EmployeeContractRow,
  EmployeeIdentityRow,
  EmployeeQualificationRow,
  EmployeeRow,
} from "@/lib/database/types";
import {
  finalizeEmployeeAction,
  saveDraftAssignmentAction,
  saveDraftPersonalAction,
  type PossibleDuplicate,
} from "@/domains/employees/actions";
import {
  discardDraftAction,
  wizardAddBeneficiaryAction,
  wizardAddDependantAction,
  wizardAddQualificationAction,
  wizardAddSkillAction,
  wizardRemoveRowAction,
  wizardUploadDocumentAction,
} from "@/domains/employees/wizard-actions";
import { Button } from "@/components/ui/button";
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import { cn } from "@/lib/utils";

/* ----------------------------- shared bits ------------------------------ */

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

function Field({
  label, name, defaultValue, type = "text", required, errors, ...rest
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  type?: string;
  required?: boolean;
  errors?: string[];
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`f-${name}`}>{label}</Label>
      <Input
        id={`f-${name}`}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue ?? ""}
        aria-invalid={Boolean(errors?.length)}
        {...rest}
      />
      <FieldErrors errors={errors} />
    </div>
  );
}

export function WizardStepper({
  steps, current, draftId,
}: {
  steps: string[];
  current: number;
  draftId: string | null;
}) {
  return (
    <ol className="grid gap-1 sm:grid-cols-3 lg:grid-cols-6" aria-label="Registration steps">
      {steps.map((label, i) => {
        const n = i + 1;
        const active = n === current;
        const done = n < current;
        const reachable = draftId && n > 1;
        const body = (
          <span
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs",
              active && "border-primary bg-primary/10 font-medium text-primary",
              done && "text-muted-foreground",
              !active && !done && "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px]",
                active && "border-primary",
                done && "border-emerald-500 bg-emerald-500 text-white",
              )}
            >
              {done ? <Check className="size-3" aria-hidden /> : n}
            </span>
            {label}
          </span>
        );
        return (
          <li key={label}>
            {reachable || n === 1 ? (
              <Link
                href={
                  draftId
                    ? `/employees/new?draft=${draftId}&step=${n}`
                    : `/employees/new?draft=start&step=1`
                }
              >
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function DiscardDraftButton({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="Discard draft">
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Discard this draft?</DialogTitle>
          <DialogDescription>
            The draft and any details entered so far will be removed. Finalised
            employees are never deleted — this only applies to unfinished drafts.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await discardDraftAction(employeeId);
                if (r.ok) { toast.success("Draft discarded."); setOpen(false); }
                else toast.error(r.message);
              })
            }
          >
            {pending ? "Discarding…" : "Discard draft"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------- step 1 --------------------------------- */

export function StepPersonalForm({
  companyId, draft, identity,
}: {
  companyId: string;
  draft: EmployeeRow | null;
  identity: EmployeeIdentityRow | null;
}) {
  const router = useRouter();
  const [duplicates, setDuplicates] = useState<PossibleDuplicate[] | null>(null);
  const [savedId, setSavedId] = useState<string | null>(draft?.id ?? null);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ employeeId: string; duplicates: PossibleDuplicate[] }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveDraftPersonalAction(prev, formData);
    if (result.ok) {
      setSavedId(result.data.employeeId);
      if (result.data.duplicates.length > 0) {
        setDuplicates(result.data.duplicates);
        toast.warning("Possible duplicates found — review before continuing.");
      } else {
        toast.success("Draft saved.");
        router.push(`/employees/new?draft=${result.data.employeeId}&step=2`);
      }
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const err = (k: string) => failure?.fieldErrors?.[k];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Personal, identity & contact</CardTitle>
        <CardDescription>
          Duplicate checks run on save using national ID, passport, email,
          phone, and name with date of birth.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          {savedId ? <input type="hidden" name="employee_id" value={savedId} /> : null}
          <FormError message={failure?.message} />

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Title" name="title" defaultValue={draft?.title} placeholder="Mr / Ms / Dr" />
            <Field label="First name" name="first_name" required defaultValue={draft?.first_name} errors={err("first_name")} />
            <Field label="Surname" name="surname" required defaultValue={draft?.surname} errors={err("surname")} />
            <Field label="Middle names" name="middle_names" defaultValue={draft?.middle_names} />
            <Field label="Preferred name" name="preferred_name" defaultValue={draft?.preferred_name} />
            <Field label="Previous surname" name="previous_surname" defaultValue={draft?.previous_surname} />
            <div className="grid gap-1.5">
              <Label htmlFor="f-gender">Gender</Label>
              <select id="f-gender" name="gender" defaultValue={draft?.gender ?? "unspecified"} className={selectClass}>
                {["unspecified","female","male","other"].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <Field label="Date of birth" name="date_of_birth" type="date" defaultValue={draft?.date_of_birth} errors={err("date_of_birth")} />
            <Field label="Nationality" name="nationality" defaultValue={draft?.nationality ?? "Zimbabwean"} />
            <div className="grid gap-1.5">
              <Label htmlFor="f-marital">Marital status</Label>
              <select id="f-marital" name="marital_status" defaultValue={draft?.marital_status ?? "unspecified"} className={selectClass}>
                {["unspecified","single","married","divorced","widowed","other"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <Field label="National ID" name="national_id" defaultValue={identity?.national_id} placeholder="63-123456A70" />
            <Field label="Passport number" name="passport_number" defaultValue={identity?.passport_number} />
            <Field label="Personal email" name="personal_email" type="email" defaultValue={draft?.personal_email} errors={err("personal_email")} />
            <Field label="Work email" name="work_email" type="email" defaultValue={draft?.work_email} errors={err("work_email")} />
            <Field label="Phone" name="phone" defaultValue={draft?.phone} />
            <Field label="Alternative phone" name="alt_phone" defaultValue={draft?.alt_phone} />
          </div>

          {duplicates && duplicates.length > 0 ? (
            <div className="rounded-md border border-amber-400/60 bg-amber-50 p-4 dark:bg-amber-950/40">
              <p className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className="size-4 text-amber-600" aria-hidden />
                Possible duplicates — review before continuing
              </p>
              <ul className="mt-2 grid gap-1 text-sm">
                {duplicates.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2">
                    <Link href={`/employees/${d.id}`} target="_blank" className="font-medium hover:underline">
                      {d.full_name}
                    </Link>
                    <span className="text-muted-foreground">({d.employee_number ?? "no number"})</span>
                    {d.matched_on.map((m) => (
                      <Badge key={m} variant="secondary">{m}</Badge>
                    ))}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Records are never merged automatically. Continue only if this is
                a different person (or a legitimate rehire).
              </p>
              {savedId ? (
                <Button asChild size="sm" variant="outline" className="mt-3">
                  <Link href={`/employees/new?draft=${savedId}&step=2`}>Continue anyway</Link>
                </Button>
              ) : null}
            </div>
          ) : null}

          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save & continue"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* ------------------------------- step 2 --------------------------------- */

interface Option { id: string; name?: string; title?: string; label?: string }

function SelectField({
  label, name, options, defaultValue, labelKey = "name", errors,
}: {
  label: string; name: string; options: Option[];
  defaultValue?: string | null; labelKey?: "name" | "title" | "label";
  errors?: string[];
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`f-${name}`}>{label}</Label>
      <select id={`f-${name}`} name={name} defaultValue={defaultValue ?? ""} className={selectClass}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o[labelKey] ?? o.name ?? o.title ?? o.label ?? o.id}
          </option>
        ))}
      </select>
      <FieldErrors errors={errors} />
    </div>
  );
}

export function StepAssignmentForm({
  employeeId, draft, assignment, contract,
  departments, branches, grades, positions, managers,
}: {
  employeeId: string;
  draft: EmployeeRow;
  assignment: EmployeeAssignmentRow | null;
  contract: EmployeeContractRow | null;
  departments: Option[];
  branches: Option[];
  grades: Option[];
  positions: Option[];
  managers: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await saveDraftAssignmentAction(prev, formData);
      if (result.ok) {
        toast.success("Assignment saved.");
        router.push(`/employees/new?draft=${employeeId}&step=3`);
      }
      return result;
    },
    undefined,
  );
  const failure = state && !state.ok ? state : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Organisation, position & contract</CardTitle>
        <CardDescription>Places the employee in the structure and sets the initial contract.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField label="Branch" name="branch_id" errors={failure?.fieldErrors?.branch_id} options={branches} defaultValue={assignment?.branch_id} />
            <SelectField label="Department" name="department_id" errors={failure?.fieldErrors?.department_id} options={departments} defaultValue={assignment?.department_id} />
            <SelectField label="Position" name="position_id" errors={failure?.fieldErrors?.position_id} options={positions} defaultValue={assignment?.position_id} labelKey="title" />
            <SelectField label="Job grade" name="job_grade_id" errors={failure?.fieldErrors?.job_grade_id} options={grades} defaultValue={assignment?.job_grade_id} />
            <Field label="Job title" name="job_title" defaultValue={assignment?.job_title} required errors={failure?.fieldErrors?.job_title} />
            <SelectField label="Reporting manager" name="manager_employee_id" errors={failure?.fieldErrors?.manager_employee_id} options={managers} defaultValue={assignment?.manager_employee_id} labelKey="label" />
            <div className="grid gap-1.5">
              <Label htmlFor="f-employment_type">Employment type</Label>
              <select id="f-employment_type" name="employment_type" defaultValue={draft.employment_type} className={selectClass}>
                {["permanent","fixed_term","contract","temporary","intern","consultant"].map((t) => (
                  <option key={t} value={t}>{t.replaceAll("_", " ")}</option>
                ))}
              </select>
            </div>
            <Field label="Employee category" name="employee_category" defaultValue={draft.employee_category} placeholder="general / professional / management" />
            <Field label="Start date" name="start_date" type="date" required defaultValue={contract?.start_date ?? draft.current_start_date} errors={failure?.fieldErrors?.start_date} />
            <Field label="Contract end date" name="contract_end_date" type="date" defaultValue={contract?.end_date} errors={failure?.fieldErrors?.contract_end_date} />
            <Field label="Probation end date" name="probation_end_date" type="date" defaultValue={contract?.probation_end} />
            <Field label="Notice period (days)" name="notice_period_days" type="number" defaultValue={draft.notice_period_days != null ? String(draft.notice_period_days) : "30"} />
            <Field label="Standard weekly hours" name="standard_weekly_hours" type="number" defaultValue={draft.standard_weekly_hours != null ? String(draft.standard_weekly_hours) : "40"} />
            <label className="mt-6 flex items-center gap-2 text-sm">
              <input type="checkbox" name="remote_work_eligible" defaultChecked={draft.remote_work_eligible} className="size-4 accent-primary" />
              Eligible for remote work
            </label>
          </div>
          <div>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save & continue"}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* --------------------------- steps 3, 4, 5 ------------------------------- */

function RemoveRowButton({
  table, rowId, employeeId,
}: {
  table: "employee_qualifications" | "employee_skills" | "dependants" | "beneficiaries";
  rowId: string;
  employeeId: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost" size="icon" aria-label="Remove" disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await wizardRemoveRowAction(table, rowId, employeeId);
          if (!r.ok) toast.error(r.message);
        })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}

export function StepTalentForm({
  employeeId, qualifications, skills,
}: {
  employeeId: string;
  qualifications: EmployeeQualificationRow[];
  skills: { id: string; proficiency: number; skills: { name: string } | null }[];
}) {
  const [qState, qAction, qPending] = useActionState<ActionResult | undefined, FormData>(
    async (p, f) => {
      const r = await wizardAddQualificationAction(p, f);
      if (r.ok) toast.success("Qualification added.");
      return r;
    }, undefined);
  const [sState, sAction, sPending] = useActionState<ActionResult | undefined, FormData>(
    async (p, f) => {
      const r = await wizardAddSkillAction(p, f);
      if (r.ok) toast.success("Skill added.");
      return r;
    }, undefined);
  const qFail = qState && !qState.ok ? qState : undefined;
  const sFail = sState && !sState.ok ? sState : undefined;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Qualifications</CardTitle>
          <CardDescription>Optional now — more detail can be added on the profile later.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {qualifications.length > 0 ? (
            <ul className="grid gap-2">
              {qualifications.map((q) => (
                <li key={q.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{q.name}</span>
                    <span className="text-muted-foreground"> · {q.qualification_type}{q.institution ? ` · ${q.institution}` : ""}{q.year_obtained ? ` · ${q.year_obtained}` : ""}</span>
                  </span>
                  <RemoveRowButton table="employee_qualifications" rowId={q.id} employeeId={employeeId} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None added yet.</p>}
          <form action={qAction} className="grid gap-3 sm:grid-cols-4" noValidate>
            <input type="hidden" name="employee_id" value={employeeId} />
            <div className="grid gap-1.5">
              <Label htmlFor="q-type">Type</Label>
              <select id="q-type" name="qualification_type" className={selectClass} defaultValue="certificate">
                {["degree","diploma","certificate","professional","school","licence","other"].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <Field label="Name" name="name" required errors={qFail?.fieldErrors?.name} />
            <Field label="Institution" name="institution" />
            <Field label="Year" name="year_obtained" type="number" errors={qFail?.fieldErrors?.year_obtained} />
            <div className="sm:col-span-4">
              <FormError message={qFail?.message} />
              <Button type="submit" variant="secondary" disabled={qPending}>
                {qPending ? "Adding…" : "Add qualification"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Skills</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          {skills.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {skills.map((s) => (
                <li key={s.id} className="flex items-center gap-1 rounded-full border py-1 pl-3 pr-1 text-sm">
                  {s.skills?.name ?? "Skill"} · {s.proficiency}/5
                  <RemoveRowButton table="employee_skills" rowId={s.id} employeeId={employeeId} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None added yet.</p>}
          <form action={sAction} className="grid gap-3 sm:grid-cols-3" noValidate>
            <input type="hidden" name="employee_id" value={employeeId} />
            <Field label="Skill" name="skill_name" required errors={sFail?.fieldErrors?.skill_name} />
            <div className="grid gap-1.5">
              <Label htmlFor="s-prof">Proficiency (1–5)</Label>
              <select id="s-prof" name="proficiency" className={selectClass} defaultValue="3">
                {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="self-end">
              <FormError message={sFail?.message} />
              <Button type="submit" variant="secondary" disabled={sPending}>
                {sPending ? "Adding…" : "Add skill"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function StepFamilyForm({
  employeeId, dependants, beneficiaries,
}: {
  employeeId: string;
  dependants: DependantRow[];
  beneficiaries: BeneficiaryRow[];
}) {
  const [dState, dAction, dPending] = useActionState<ActionResult | undefined, FormData>(
    async (p, f) => { const r = await wizardAddDependantAction(p, f); if (r.ok) toast.success("Dependant added."); return r; }, undefined);
  const [bState, bAction, bPending] = useActionState<ActionResult | undefined, FormData>(
    async (p, f) => { const r = await wizardAddBeneficiaryAction(p, f); if (r.ok) toast.success("Beneficiary added."); return r; }, undefined);
  const dFail = dState && !dState.ok ? dState : undefined;
  const bFail = bState && !bState.ok ? bState : undefined;

  const totalPct = beneficiaries.reduce((sum, b) => sum + (b.percentage ?? 0), 0);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Dependants</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          {dependants.length > 0 ? (
            <ul className="grid gap-2">
              {dependants.map((d) => (
                <li key={d.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{d.full_name}</span>
                    <span className="text-muted-foreground"> · {d.relationship}{d.date_of_birth ? ` · b. ${new Date(d.date_of_birth).toLocaleDateString("en-GB")}` : ""}</span>
                    {d.is_medical_aid_dependant ? <Badge variant="secondary" className="ml-2">Medical aid</Badge> : null}
                  </span>
                  <RemoveRowButton table="dependants" rowId={d.id} employeeId={employeeId} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None added yet.</p>}
          <form action={dAction} className="grid gap-3 sm:grid-cols-4" noValidate>
            <input type="hidden" name="employee_id" value={employeeId} />
            <Field label="Full name" name="full_name" required errors={dFail?.fieldErrors?.full_name} />
            <div className="grid gap-1.5">
              <Label htmlFor="d-rel">Relationship</Label>
              <select id="d-rel" name="relationship" className={selectClass} defaultValue="child">
                {["spouse","child","parent","sibling","other"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <Field label="Date of birth" name="date_of_birth" type="date" />
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" name="is_medical_aid_dependant" className="size-4 accent-primary" />
              Medical aid
            </label>
            <div className="sm:col-span-4">
              <FormError message={dFail?.message} />
              <Button type="submit" variant="secondary" disabled={dPending}>{dPending ? "Adding…" : "Add dependant"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Beneficiaries</CardTitle>
          {beneficiaries.length > 0 && totalPct !== 100 ? (
            <CardDescription className="text-amber-600">
              Percentages total {totalPct}% — they should sum to 100%.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-4">
          {beneficiaries.length > 0 ? (
            <ul className="grid gap-2">
              {beneficiaries.map((b) => (
                <li key={b.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{b.full_name}</span>
                    <span className="text-muted-foreground"> · {b.relationship}{b.percentage != null ? ` · ${b.percentage}%` : ""}</span>
                  </span>
                  <RemoveRowButton table="beneficiaries" rowId={b.id} employeeId={employeeId} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None added yet.</p>}
          <form action={bAction} className="grid gap-3 sm:grid-cols-3" noValidate>
            <input type="hidden" name="employee_id" value={employeeId} />
            <Field label="Full name" name="full_name" required errors={bFail?.fieldErrors?.full_name} />
            <Field label="Relationship" name="relationship" required errors={bFail?.fieldErrors?.relationship} />
            <Field label="Percentage" name="percentage" type="number" errors={bFail?.fieldErrors?.percentage} />
            <div className="sm:col-span-3">
              <FormError message={bFail?.message} />
              <Button type="submit" variant="secondary" disabled={bPending}>{bPending ? "Adding…" : "Add beneficiary"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function StepDocumentsForm({
  employeeId, categories, documents,
}: {
  employeeId: string;
  categories: DocumentCategoryRow[];
  documents: { id: string; title: string; document_categories: { name: string } | null }[];
}) {
  const [state, formAction, pending] = useActionState<ActionResult | undefined, FormData>(
    async (p, f) => { const r = await wizardUploadDocumentAction(p, f); if (r.ok) toast.success("Document uploaded."); return r; }, undefined);
  const failure = state && !state.ok ? state : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Starter documents</CardTitle>
        <CardDescription>
          Upload identity and contract documents now, or later from the profile.
          PDF, images, Word, or Excel — 10 MB max, stored privately.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {documents.length > 0 ? (
          <ul className="grid gap-2">
            {documents.map((d) => (
              <li key={d.id} className="rounded-md border px-3 py-2 text-sm">
                <span className="font-medium">{d.title}</span>
                <span className="text-muted-foreground"> · {d.document_categories?.name ?? "—"}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nothing uploaded yet.</p>}

        <form action={formAction} className="grid gap-3 sm:grid-cols-3" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <div className="grid gap-1.5">
            <Label htmlFor="doc-cat">Category</Label>
            <select id="doc-cat" name="category_id" className={selectClass} required>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <Field label="Title" name="title" required errors={failure?.fieldErrors?.title} />
          <div className="grid gap-1.5">
            <Label htmlFor="doc-file">File</Label>
            <Input id="doc-file" name="file" type="file" required
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" />
            <FieldErrors errors={failure?.fieldErrors?.file} />
          </div>
          <div className="sm:col-span-3">
            <FormError message={failure?.message} />
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending ? "Uploading…" : "Upload document"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* ------------------------------- step 6 --------------------------------- */

export function StepReview({
  employeeId, draft, assignment, contract, counts, departments,
}: {
  employeeId: string;
  draft: EmployeeRow;
  assignment: EmployeeAssignmentRow | null;
  contract: EmployeeContractRow | null;
  counts: Record<string, number>;
  departments: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const dept = departments.find((d) => d.id === assignment?.department_id)?.name;

  const rows: [string, string][] = [
    ["Name", `${draft.title ?? ""} ${draft.first_name} ${draft.middle_names ?? ""} ${draft.surname}`.replace(/\s+/g, " ").trim()],
    ["Gender / DOB", `${draft.gender}${draft.date_of_birth ? ` · ${new Date(draft.date_of_birth).toLocaleDateString("en-GB")}` : ""}`],
    ["Contact", [draft.phone, draft.personal_email ?? draft.work_email].filter(Boolean).join(" · ") || "—"],
    ["Job", `${assignment?.job_title ?? "—"}${dept ? ` · ${dept}` : ""}`],
    ["Employment", `${draft.employment_type.replaceAll("_", " ")} from ${contract?.start_date ? new Date(contract.start_date).toLocaleDateString("en-GB") : "—"}${contract?.end_date ? ` to ${new Date(contract.end_date).toLocaleDateString("en-GB")}` : ""}`],
    ["Qualifications / skills", `${counts.qualifications} / ${counts.skills}`],
    ["Dependants / beneficiaries", `${counts.dependants} / ${counts.beneficiaries}`],
    ["Documents", String(counts.documents)],
  ];

  const missing: string[] = [];
  if (!draft.first_name || !draft.surname) missing.push("Name (step 1)");
  if (!assignment) missing.push("Organisation assignment (step 2)");
  if (!contract) missing.push("Contract (step 2)");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Review & confirm</CardTitle>
        <CardDescription>
          Finalising allocates the employee number, activates the record, and
          opens the employment history.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <dl className="grid gap-2">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-3 gap-2 border-b pb-2 text-sm last:border-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="col-span-2">{v}</dd>
            </div>
          ))}
        </dl>

        {missing.length > 0 ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <p className="font-medium">Before finalising, complete:</p>
            <ul className="mt-1 list-disc pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        ) : null}

        <div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button disabled={missing.length > 0}>Finalise employee</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Finalise this employee?</DialogTitle>
                <DialogDescription>
                  An employee number will be allocated and the record becomes
                  active. Further changes then go through the change-request
                  workflow.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await finalizeEmployeeAction(employeeId);
                      if (r.ok) {
                        toast.success(`Employee created — number ${r.data.employeeNumber}.`);
                        router.push(`/employees/${employeeId}`);
                      } else {
                        toast.error(r.message);
                        setOpen(false);
                      }
                    })
                  }
                >
                  {pending ? "Finalising…" : "Confirm & finalise"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </CardContent>
    </Card>
  );
}
