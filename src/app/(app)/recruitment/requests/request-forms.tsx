"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import {
  createVacancyAction,
  createWorkforceRequestAction,
  decideWorkforceRequestAction,
  submitWorkforceRequestAction,
} from "@/domains/recruitment/actions";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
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
import { Checkbox } from "@/components/ui/checkbox";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import {
  EMPLOYMENT_TYPE_OPTIONS,
  REQUEST_TYPE_OPTIONS,
  plural,
  selectClass,
} from "../format";

export interface LookupOption {
  id: string;
  label: string;
}

/**
 * Raise a workforce request. Nothing may be recruited for until headcount has
 * been granted here, so the form insists on a justification and lets the
 * requester choose between keeping a draft and sending it for decision.
 */
export function NewWorkforceRequestDialog({
  companyId,
  departments,
  branches,
  positions,
  grades,
}: {
  companyId: string;
  departments: LookupOption[];
  branches: LookupOption[];
  positions: LookupOption[];
  grades: LookupOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ requestId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createWorkforceRequestAction(prev, formData);
    if (result.ok) {
      toast.success(
        formData.get("intent") === "submit"
          ? "Workforce request submitted for decision."
          : "Workforce request saved as a draft.",
      );
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New request
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New workforce request</DialogTitle>
          <DialogDescription>
            A vacancy can only be opened against approved headcount, so this is
            where hiring starts. Someone other than you has to approve it.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="wr-reference">Reference</Label>
              <Input
                id="wr-reference"
                name="reference"
                required
                minLength={3}
                maxLength={40}
                placeholder="WR-2026-002"
              />
              <FieldErrors errors={field("reference")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-title">Job title</Label>
              <Input
                id="wr-title"
                name="job_title"
                required
                maxLength={150}
                placeholder="Cashier"
              />
              <FieldErrors errors={field("job_title")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="wr-department">Department</Label>
              <select
                id="wr-department"
                name="department_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not specified</option>
                {departments.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("department_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-branch">Branch</Label>
              <select
                id="wr-branch"
                name="branch_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not specified</option>
                {branches.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("branch_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-position">Position</Label>
              <select
                id="wr-position"
                name="position_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not specified</option>
                {positions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("position_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-grade">Grade</Label>
              <select
                id="wr-grade"
                name="grade_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not specified</option>
                {grades.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("grade_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="wr-headcount">Headcount</Label>
              <Input
                id="wr-headcount"
                name="headcount"
                type="number"
                min={1}
                max={500}
                defaultValue={1}
                required
              />
              <FieldErrors errors={field("headcount")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-employment-type">Employment type</Label>
              <select
                id="wr-employment-type"
                name="employment_type"
                defaultValue="permanent"
                className={selectClass}
              >
                {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("employment_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-request-type">Request type</Label>
              <select
                id="wr-request-type"
                name="request_type"
                defaultValue="new"
                className={selectClass}
              >
                {REQUEST_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("request_type")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="wr-justification">Justification</Label>
            <Textarea
              id="wr-justification"
              name="justification"
              required
              rows={3}
              minLength={20}
              maxLength={2000}
              placeholder="Why this headcount is needed, and what happens without it…"
            />
            <FieldErrors errors={field("justification")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="wr-required-by">Required by</Label>
              <Input id="wr-required-by" name="required_by" type="date" />
              <FieldErrors errors={field("required_by")} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="wr-budgeted" name="is_budgeted" />
              <Label htmlFor="wr-budgeted" className="font-normal">
                This headcount is budgeted
              </Label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="wr-budget-ref">Budget reference</Label>
              <Input
                id="wr-budget-ref"
                name="budget_reference"
                maxLength={120}
                placeholder="Optional"
              />
              <FieldErrors errors={field("budget_reference")} />
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <div className="grid gap-2">
                <Label htmlFor="wr-budget-amount">Budget amount</Label>
                <Input
                  id="wr-budget-amount"
                  name="budget_amount"
                  type="number"
                  min={0}
                  step="0.01"
                />
                <FieldErrors errors={field("budget_amount")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="wr-currency">Currency</Label>
                <Input
                  id="wr-currency"
                  name="currency_code"
                  maxLength={3}
                  placeholder="USD"
                  className="uppercase"
                />
                <FieldErrors errors={field("currency_code")} />
              </div>
            </div>
          </div>

          {/* The submitting button carries the intent, so the choice travels
              with the form data rather than through component state. */}
          <DialogFooter>
            <Button
              type="submit"
              name="intent"
              value="draft"
              variant="outline"
              disabled={pending}
            >
              {pending ? "Saving…" : "Save draft"}
            </Button>
            <Button type="submit" name="intent" value="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit for approval"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Send a draft request to the approver. */
export function SubmitRequestButton({ requestId }: { requestId: string }) {
  const [pending, setPending] = useState(false);

  const submit = async () => {
    setPending(true);
    const result = await submitWorkforceRequestAction(requestId);
    setPending(false);
    if (result.ok) toast.success("Workforce request submitted for decision.");
    else toast.error(result.message);
  };

  return (
    <Button variant="outline" size="xs" disabled={pending} onClick={submit}>
      {pending ? "Working…" : "Submit"}
    </Button>
  );
}

export interface RequestView {
  id: string;
  reference: string | null;
  jobTitle: string;
  headcount: number;
  departmentName: string | null;
  employmentType: string;
  requestType: string;
  justification: string;
  requiredBy: string;
  budgetLabel: string;
  requestedBy: string;
  submittedLabel: string;
}

/**
 * Approve or reject submitted headcount. The database refuses an approval by
 * the person who raised the request — that refusal is shown verbatim.
 */
export function DecideRequestDialog({ request }: { request: RequestView }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  const decide = async (action: "approve" | "reject") => {
    const trimmed = note.trim();
    if (action === "reject" && trimmed.length < 5) {
      toast.error("A rejection must record a reason.");
      return;
    }
    setPending(true);
    const result = await decideWorkforceRequestAction(
      request.id,
      action,
      trimmed || undefined,
    );
    setPending(false);
    if (result.ok) {
      toast.success(
        action === "approve"
          ? `Headcount approved — ${plural(request.headcount, "post")} may now be advertised.`
          : "Workforce request rejected.",
      );
      setOpen(false);
      setNote("");
    } else {
      toast.error(result.message);
    }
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
          <DialogTitle>Workforce request</DialogTitle>
          <DialogDescription>
            {request.reference ?? "No reference"} · raised by{" "}
            {request.requestedBy} · {request.submittedLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Job title
              </dt>
              <dd className="text-sm">{request.jobTitle}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Headcount
              </dt>
              <dd className="text-sm tabular-nums">{request.headcount}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Department
              </dt>
              <dd className="text-sm">{request.departmentName ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Employment
              </dt>
              <dd className="text-sm">
                {request.employmentType} · {request.requestType}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Required by
              </dt>
              <dd className="text-sm">{request.requiredBy}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Budget
              </dt>
              <dd className="text-sm">{request.budgetLabel}</dd>
            </div>
          </dl>
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Justification
            </p>
            <p className="text-sm">{request.justification}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`wr-note-${request.id}`}>
              Decision note{" "}
              <span className="text-muted-foreground">
                (required to reject)
              </span>
            </Label>
            <Textarea
              id={`wr-note-${request.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Recorded against the request and the audit trail…"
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
            {pending ? "Working…" : "Approve headcount"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface VacancyDraft {
  requestId: string;
  companyId: string;
  reference: string | null;
  jobTitle: string;
  remainingHeadcount: number;
  employmentType: string;
  departmentId: string | null;
  branchId: string | null;
  positionId: string | null;
  gradeId: string | null;
}

/**
 * Open a vacancy against an approved request. Department, position and grade
 * come from the request itself — the record that authorised them — and the
 * database refuses anything beyond the approved headcount.
 */
export function OpenVacancyDialog({ draft }: { draft: VacancyDraft }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ vacancyId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createVacancyAction(prev, formData);
    if (result.ok) {
      toast.success("Vacancy opened.");
      setOpen(false);
      router.push(`/recruitment/vacancies/${result.data.vacancyId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const suggestedReference = draft.reference
    ? draft.reference.replace(/^WR/i, "VAC")
    : "";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Open vacancy
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Open a vacancy</DialogTitle>
          <DialogDescription>
            {plural(draft.remainingHeadcount, "post")} of the approved
            headcount on {draft.reference ?? "this request"} remain unallocated.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={draft.companyId} />
          <input
            type="hidden"
            name="workforce_request_id"
            value={draft.requestId}
          />
          <input
            type="hidden"
            name="department_id"
            value={draft.departmentId ?? ""}
          />
          <input type="hidden" name="branch_id" value={draft.branchId ?? ""} />
          <input
            type="hidden"
            name="position_id"
            value={draft.positionId ?? ""}
          />
          <input type="hidden" name="grade_id" value={draft.gradeId ?? ""} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`vac-reference-${draft.requestId}`}>
                Reference
              </Label>
              <Input
                id={`vac-reference-${draft.requestId}`}
                name="reference"
                required
                minLength={3}
                maxLength={40}
                defaultValue={suggestedReference}
                placeholder="VAC-2026-002"
              />
              <FieldErrors errors={field("reference")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-title-${draft.requestId}`}>Title</Label>
              <Input
                id={`vac-title-${draft.requestId}`}
                name="title"
                required
                maxLength={150}
                defaultValue={draft.jobTitle}
              />
              <FieldErrors errors={field("title")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`vac-headcount-${draft.requestId}`}>
                Headcount
              </Label>
              <Input
                id={`vac-headcount-${draft.requestId}`}
                name="headcount"
                type="number"
                min={1}
                max={Math.max(draft.remainingHeadcount, 1)}
                defaultValue={Math.max(draft.remainingHeadcount, 1)}
                required
              />
              <FieldErrors errors={field("headcount")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-employment-${draft.requestId}`}>
                Employment type
              </Label>
              <select
                id={`vac-employment-${draft.requestId}`}
                name="employment_type"
                defaultValue={draft.employmentType}
                className={selectClass}
              >
                {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("employment_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-status-${draft.requestId}`}>Status</Label>
              <select
                id={`vac-status-${draft.requestId}`}
                name="status"
                defaultValue="open"
                className={selectClass}
              >
                <option value="open">Open</option>
                <option value="draft">Draft</option>
              </select>
              <FieldErrors errors={field("status")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`vac-summary-${draft.requestId}`}>Summary</Label>
            <Textarea
              id={`vac-summary-${draft.requestId}`}
              name="summary"
              rows={2}
              maxLength={2000}
              placeholder="What the job is, in a sentence or two…"
            />
            <FieldErrors errors={field("summary")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`vac-requirements-${draft.requestId}`}>
              Requirements
            </Label>
            <Textarea
              id={`vac-requirements-${draft.requestId}`}
              name="requirements"
              rows={2}
              maxLength={4000}
              placeholder="What a candidate must bring…"
            />
            <FieldErrors errors={field("requirements")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor={`vac-min-${draft.requestId}`}>Min salary</Label>
              <Input
                id={`vac-min-${draft.requestId}`}
                name="min_salary"
                type="number"
                min={0}
                step="0.01"
              />
              <FieldErrors errors={field("min_salary")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-max-${draft.requestId}`}>Max salary</Label>
              <Input
                id={`vac-max-${draft.requestId}`}
                name="max_salary"
                type="number"
                min={0}
                step="0.01"
              />
              <FieldErrors errors={field("max_salary")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-currency-${draft.requestId}`}>
                Currency
              </Label>
              <Input
                id={`vac-currency-${draft.requestId}`}
                name="salary_currency"
                maxLength={3}
                placeholder="USD"
                className="uppercase"
              />
              <FieldErrors errors={field("salary_currency")} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox
                id={`vac-visible-${draft.requestId}`}
                name="salary_visible"
              />
              <Label
                htmlFor={`vac-visible-${draft.requestId}`}
                className="font-normal"
              >
                Advertise the range
              </Label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`vac-opened-${draft.requestId}`}>Opened on</Label>
              <Input
                id={`vac-opened-${draft.requestId}`}
                name="opened_on"
                type="date"
              />
              <FieldErrors errors={field("opened_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`vac-target-${draft.requestId}`}>
                Target start date
              </Label>
              <Input
                id={`vac-target-${draft.requestId}`}
                name="target_start_date"
                type="date"
              />
              <FieldErrors errors={field("target_start_date")} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Opening…" : "Open vacancy"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
