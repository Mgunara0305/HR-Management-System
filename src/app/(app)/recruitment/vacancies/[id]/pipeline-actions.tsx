"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Pencil, Plus, Send } from "lucide-react";
import { toast } from "sonner";

import {
  convertCandidateAction,
  createJobPostingAction,
  createOfferAction,
  decideJobOfferAction,
  moveApplicationStageAction,
  publishJobPostingAction,
  recordBackgroundCheckAction,
  recordInterviewOutcomeAction,
  recordScreeningAction,
  scheduleInterviewAction,
  submitScorecardAction,
  updateVacancyAction,
} from "@/domains/recruitment/actions";
import type { ActionResult } from "@/lib/errors";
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
  CHECK_STATUS_OPTIONS,
  CHECK_TYPE_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  INTERVIEW_OUTCOME_OPTIONS,
  INTERVIEW_TYPE_OPTIONS,
  POSTING_CHANNEL_OPTIONS,
  RECOMMENDATION_OPTIONS,
  SCREENING_OUTCOME_OPTIONS,
  selectClass,
} from "../../format";

export interface StageOption {
  id: string;
  name: string;
  kind: string;
}

export interface EmployeeOption {
  id: string;
  label: string;
}

export interface PanellistOption {
  id: string;
  label: string;
  hasSubmitted: boolean;
}

export interface CriterionOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  weight: number;
  maxScore: number;
}

// ---------------------------------------------------------------------------
// Vacancy
// ---------------------------------------------------------------------------

export interface VacancyEditView {
  id: string;
  title: string;
  employmentType: string;
  headcount: number;
  hiringManagerId: string | null;
  recruiterId: string | null;
  summary: string | null;
  responsibilities: string | null;
  requirements: string | null;
  minSalary: string | null;
  maxSalary: string | null;
  salaryCurrency: string | null;
  salaryVisible: boolean;
  targetStartDate: string | null;
  closedOn: string | null;
  status: string;
  closeReason: string | null;
}

/**
 * Edit a vacancy. Department, position and grade are not editable here: they
 * come from the approved workforce request that authorised the headcount.
 */
export function EditVacancyDialog({
  vacancy,
  employees,
}: {
  vacancy: VacancyEditView;
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await updateVacancyAction(prev, formData);
    if (result.ok) {
      toast.success("Vacancy updated.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Pencil className="size-4" aria-hidden />
          Edit vacancy
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit vacancy</DialogTitle>
          <DialogDescription>
            Raising the headcount is checked against the approved workforce
            request — the database refuses anything beyond what was granted.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="vacancy_id" value={vacancy.id} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ev-title">Title</Label>
              <Input
                id="ev-title"
                name="title"
                required
                maxLength={150}
                defaultValue={vacancy.title}
              />
              <FieldErrors errors={field("title")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-2">
                <Label htmlFor="ev-headcount">Headcount</Label>
                <Input
                  id="ev-headcount"
                  name="headcount"
                  type="number"
                  min={1}
                  max={500}
                  required
                  defaultValue={vacancy.headcount}
                />
                <FieldErrors errors={field("headcount")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="ev-status">Status</Label>
                <select
                  id="ev-status"
                  name="status"
                  defaultValue={vacancy.status}
                  className={selectClass}
                >
                  <option value="draft">Draft</option>
                  <option value="open">Open</option>
                  <option value="on_hold">On hold</option>
                  <option value="filled">Filled</option>
                  <option value="closed">Closed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <FieldErrors errors={field("status")} />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="ev-employment">Employment type</Label>
              <select
                id="ev-employment"
                name="employment_type"
                defaultValue={vacancy.employmentType}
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
              <Label htmlFor="ev-manager">Hiring manager</Label>
              <select
                id="ev-manager"
                name="hiring_manager_id"
                defaultValue={vacancy.hiringManagerId ?? ""}
                className={selectClass}
              >
                <option value="">Not assigned</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("hiring_manager_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ev-recruiter">Recruiter</Label>
              <select
                id="ev-recruiter"
                name="recruiter_id"
                defaultValue={vacancy.recruiterId ?? ""}
                className={selectClass}
              >
                <option value="">Not assigned</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("recruiter_id")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="ev-summary">Summary</Label>
            <Textarea
              id="ev-summary"
              name="summary"
              rows={2}
              maxLength={2000}
              defaultValue={vacancy.summary ?? ""}
            />
            <FieldErrors errors={field("summary")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ev-responsibilities">Responsibilities</Label>
            <Textarea
              id="ev-responsibilities"
              name="responsibilities"
              rows={3}
              maxLength={4000}
              defaultValue={vacancy.responsibilities ?? ""}
            />
            <FieldErrors errors={field("responsibilities")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ev-requirements">Requirements</Label>
            <Textarea
              id="ev-requirements"
              name="requirements"
              rows={3}
              maxLength={4000}
              defaultValue={vacancy.requirements ?? ""}
            />
            <FieldErrors errors={field("requirements")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="ev-min">Min salary</Label>
              <Input
                id="ev-min"
                name="min_salary"
                type="number"
                min={0}
                step="0.01"
                defaultValue={vacancy.minSalary ?? ""}
              />
              <FieldErrors errors={field("min_salary")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ev-max">Max salary</Label>
              <Input
                id="ev-max"
                name="max_salary"
                type="number"
                min={0}
                step="0.01"
                defaultValue={vacancy.maxSalary ?? ""}
              />
              <FieldErrors errors={field("max_salary")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ev-currency">Currency</Label>
              <Input
                id="ev-currency"
                name="salary_currency"
                maxLength={3}
                className="uppercase"
                defaultValue={vacancy.salaryCurrency ?? ""}
              />
              <FieldErrors errors={field("salary_currency")} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox
                id="ev-visible"
                name="salary_visible"
                defaultChecked={vacancy.salaryVisible}
              />
              <Label htmlFor="ev-visible" className="font-normal">
                Show the range
              </Label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ev-target">Target start date</Label>
              <Input
                id="ev-target"
                name="target_start_date"
                type="date"
                defaultValue={vacancy.targetStartDate ?? ""}
              />
              <FieldErrors errors={field("target_start_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ev-closed">Closed on</Label>
              <Input
                id="ev-closed"
                name="closed_on"
                type="date"
                defaultValue={vacancy.closedOn ?? ""}
              />
              <FieldErrors errors={field("closed_on")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="ev-close-reason">
              Close reason{" "}
              <span className="text-muted-foreground">
                (required to close or cancel)
              </span>
            </Label>
            <Textarea
              id="ev-close-reason"
              name="close_reason"
              rows={2}
              maxLength={500}
              defaultValue={vacancy.closeReason ?? ""}
            />
            <FieldErrors errors={field("close_reason")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save vacancy"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Adverts
// ---------------------------------------------------------------------------

export function NewJobPostingDialog({ vacancyId }: { vacancyId: string }) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createJobPostingAction(prev, formData);
    if (result.ok) {
      toast.success("Advert saved.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          New advert
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New advert</DialogTitle>
          <DialogDescription>
            One vacancy can be advertised on several channels. An advert is only
            visible once it is published.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="vacancy_id" value={vacancyId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="jp-channel">Channel</Label>
              <select
                id="jp-channel"
                name="channel"
                defaultValue="internal"
                className={selectClass}
              >
                {POSTING_CHANNEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("channel")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="jp-channel-name">Channel name</Label>
              <Input
                id="jp-channel-name"
                name="channel_name"
                maxLength={120}
                placeholder="Optional — e.g. the job board"
              />
              <FieldErrors errors={field("channel_name")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="jp-title">Advert title</Label>
            <Input id="jp-title" name="advert_title" required maxLength={150} />
            <FieldErrors errors={field("advert_title")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="jp-body">Advert body</Label>
            <Textarea
              id="jp-body"
              name="advert_body"
              required
              rows={4}
              minLength={20}
              maxLength={8000}
            />
            <FieldErrors errors={field("advert_body")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="jp-opens">Opens on</Label>
              <Input id="jp-opens" name="opens_on" type="date" />
              <FieldErrors errors={field("opens_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="jp-closes">Closes on</Label>
              <Input id="jp-closes" name="closes_on" type="date" />
              <FieldErrors errors={field("closes_on")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="jp-url">External URL</Label>
            <Input
              id="jp-url"
              name="external_url"
              maxLength={500}
              placeholder="Optional"
            />
            <FieldErrors errors={field("external_url")} />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox id="jp-publish" name="publish_now" />
            <Label htmlFor="jp-publish" className="font-normal">
              Publish immediately
            </Label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save advert"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PublishPostingButton({ postingId }: { postingId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="xs"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await publishJobPostingAction(postingId);
          if (result.ok) toast.success("Advert published.");
          else toast.error(result.message);
        })
      }
    >
      <Send className="size-3" aria-hidden />
      {pending ? "Publishing…" : "Publish"}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Pipeline movement
// ---------------------------------------------------------------------------

/**
 * Move an application to another stage. Moving into a rejection stage closes
 * the application, so a reason is required before the control will submit.
 */
export function MoveStageDialog({
  applicationId,
  candidateLabel,
  currentStageId,
  stages,
}: {
  applicationId: string;
  candidateLabel: string;
  currentStageId: string | null;
  stages: StageOption[];
}) {
  const [open, setOpen] = useState(false);
  const [stageId, setStageId] = useState(currentStageId ?? stages[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const target = stages.find((stage) => stage.id === stageId);
  const rejecting = target?.kind === "rejected";

  const move = () => {
    if (!stageId) {
      toast.error("Choose the stage to move to.");
      return;
    }
    if (stageId === currentStageId) {
      toast.error("That application is already in this stage.");
      return;
    }
    const trimmed = note.trim();
    if (rejecting && trimmed.length < 5) {
      toast.error("Record why this candidate is not being taken forward.");
      return;
    }
    startTransition(async () => {
      const result = await moveApplicationStageAction(
        applicationId,
        stageId,
        trimmed || undefined,
      );
      if (result.ok) {
        toast.success(`Moved to ${target?.name ?? "the next stage"}.`);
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
          Move
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Move through the pipeline</DialogTitle>
          <DialogDescription>
            {candidateLabel} — every movement is recorded in the stage history
            of the application, which cannot be rewritten.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`stage-${applicationId}`}>Stage</Label>
            <select
              id={`stage-${applicationId}`}
              value={stageId}
              onChange={(event) => setStageId(event.target.value)}
              className={selectClass}
            >
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                  {stage.id === currentStageId ? " (current)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`stage-note-${applicationId}`}>
              Note{" "}
              <span className="text-muted-foreground">
                {rejecting ? "(required)" : "(optional)"}
              </span>
            </Label>
            <Textarea
              id={`stage-note-${applicationId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder={
                rejecting
                  ? "Why this candidate is not being taken forward…"
                  : "Anything the panel should know…"
              }
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant={rejecting ? "destructive" : "default"}
            disabled={pending}
            onClick={move}
          >
            {pending ? "Moving…" : rejecting ? "Reject application" : "Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Screening
// ---------------------------------------------------------------------------

export function RecordScreeningDialog({
  applicationId,
  candidateLabel,
}: {
  applicationId: string;
  candidateLabel: string;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordScreeningAction(prev, formData);
    if (result.ok) {
      toast.success("Screening recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Record screening
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record screening</DialogTitle>
          <DialogDescription>
            {candidateLabel} — the score you record here becomes the screening
            score shown for this application on the pipeline board.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="application_id" value={applicationId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`sc-outcome-${applicationId}`}>Outcome</Label>
              <select
                id={`sc-outcome-${applicationId}`}
                name="outcome"
                defaultValue="pending"
                className={selectClass}
              >
                {SCREENING_OUTCOME_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("outcome")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`sc-score-${applicationId}`}>Score (0–100)</Label>
              <Input
                id={`sc-score-${applicationId}`}
                name="score"
                type="number"
                min={0}
                max={100}
                step="0.01"
              />
              <FieldErrors errors={field("score")} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox id={`sc-min-${applicationId}`} name="meets_minimum" />
            <Label htmlFor={`sc-min-${applicationId}`} className="font-normal">
              Meets the minimum requirements
            </Label>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`sc-notes-${applicationId}`}>Notes</Label>
            <Textarea
              id={`sc-notes-${applicationId}`}
              name="notes"
              rows={3}
              maxLength={2000}
            />
            <FieldErrors errors={field("notes")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`sc-reject-${applicationId}`}>
              Rejection reason{" "}
              <span className="text-muted-foreground">
                (required when the outcome is rejected)
              </span>
            </Label>
            <Textarea
              id={`sc-reject-${applicationId}`}
              name="reject_reason"
              rows={2}
              maxLength={500}
            />
            <FieldErrors errors={field("reject_reason")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record screening"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

export function ScheduleInterviewDialog({
  applicationId,
  candidateLabel,
  nextRound,
  stages,
  employees,
}: {
  applicationId: string;
  candidateLabel: string;
  nextRound: number;
  stages: StageOption[];
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ interviewId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await scheduleInterviewAction(prev, formData);
    if (result.ok) {
      toast.success("Interview scheduled.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <CalendarPlus className="size-3" aria-hidden />
          Schedule interview
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule an interview</DialogTitle>
          <DialogDescription>
            {candidateLabel} — panel members chosen here can each file their own
            scorecard afterwards.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="application_id" value={applicationId} />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`iv-round-${applicationId}`}>Round</Label>
              <Input
                id={`iv-round-${applicationId}`}
                name="round_number"
                type="number"
                min={1}
                max={20}
                required
                defaultValue={nextRound}
              />
              <FieldErrors errors={field("round_number")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`iv-type-${applicationId}`}>Type</Label>
              <select
                id={`iv-type-${applicationId}`}
                name="interview_type"
                defaultValue="panel"
                className={selectClass}
              >
                {INTERVIEW_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("interview_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`iv-stage-${applicationId}`}>Stage</Label>
              <select
                id={`iv-stage-${applicationId}`}
                name="stage_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Not linked</option>
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("stage_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`iv-start-${applicationId}`}>Starts</Label>
              <Input
                id={`iv-start-${applicationId}`}
                name="scheduled_start"
                type="datetime-local"
                required
              />
              <FieldErrors errors={field("scheduled_start")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`iv-end-${applicationId}`}>Ends</Label>
              <Input
                id={`iv-end-${applicationId}`}
                name="scheduled_end"
                type="datetime-local"
              />
              <FieldErrors errors={field("scheduled_end")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`iv-location-${applicationId}`}>Location</Label>
              <Input
                id={`iv-location-${applicationId}`}
                name="location"
                maxLength={200}
              />
              <FieldErrors errors={field("location")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`iv-link-${applicationId}`}>Meeting link</Label>
              <Input
                id={`iv-link-${applicationId}`}
                name="meeting_link"
                maxLength={500}
              />
              <FieldErrors errors={field("meeting_link")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`iv-panel-${applicationId}`}>
              Panel{" "}
              <span className="text-muted-foreground">
                (hold Ctrl or Cmd to choose several; the first is the lead)
              </span>
            </Label>
            <select
              id={`iv-panel-${applicationId}`}
              name="panellist_ids"
              multiple
              size={5}
              className="border-input w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.label}
                </option>
              ))}
            </select>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Scheduling…" : "Schedule interview"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InterviewOutcomeDialog({
  interviewId,
  label,
}: {
  interviewId: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<
    "completed" | "cancelled" | "no_show" | "rescheduled"
  >("completed");
  const [outcome, setOutcome] = useState<"proceed" | "reject" | "hold">("proceed");
  const [summary, setSummary] = useState("");
  const [pending, startTransition] = useTransition();

  const save = () => {
    startTransition(async () => {
      const result = await recordInterviewOutcomeAction(
        interviewId,
        status,
        status === "completed" ? outcome : null,
        summary.trim() || undefined,
      );
      if (result.ok) {
        toast.success("Interview updated.");
        setOpen(false);
        setSummary("");
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Record outcome
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Interview outcome</DialogTitle>
          <DialogDescription>{label}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`io-status-${interviewId}`}>Status</Label>
              <select
                id={`io-status-${interviewId}`}
                value={status}
                onChange={(event) =>
                  setStatus(
                    event.target.value as
                      | "completed"
                      | "cancelled"
                      | "no_show"
                      | "rescheduled",
                  )
                }
                className={selectClass}
              >
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="no_show">No show</option>
                <option value="rescheduled">Rescheduled</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`io-outcome-${interviewId}`}>Outcome</Label>
              <select
                id={`io-outcome-${interviewId}`}
                value={outcome}
                disabled={status !== "completed"}
                onChange={(event) =>
                  setOutcome(event.target.value as "proceed" | "reject" | "hold")
                }
                className={selectClass}
              >
                {INTERVIEW_OUTCOME_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`io-summary-${interviewId}`}>Summary</Label>
            <Textarea
              id={`io-summary-${interviewId}`}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="What the panel concluded…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save outcome"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * File a scorecard. Each criterion is scored on its own scale; the weighted
 * result is computed by the database from these lines, never here.
 */
export function SubmitScorecardDialog({
  interviewId,
  label,
  panellists,
  criteria,
}: {
  interviewId: string;
  label: string;
  panellists: PanellistOption[];
  criteria: CriterionOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await submitScorecardAction(prev, formData);
    if (result.ok) {
      toast.success("Scorecard filed — the database recalculated the scores.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const outstanding = panellists.filter((panellist) => !panellist.hasSubmitted);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Add scorecard
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Interview scorecard</DialogTitle>
          <DialogDescription>
            {label} — score each criterion on its own scale. The weighted total
            is recalculated by the database from these lines.
          </DialogDescription>
        </DialogHeader>

        {criteria.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No interview criteria are configured for this company, so a
            scorecard cannot be scored yet.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />
            <input type="hidden" name="interview_id" value={interviewId} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`sk-panellist-${interviewId}`}>
                  Panel member
                </Label>
                <select
                  id={`sk-panellist-${interviewId}`}
                  name="panellist_id"
                  defaultValue={outstanding[0]?.id ?? ""}
                  className={selectClass}
                >
                  <option value="">Not linked to a panel member</option>
                  {outstanding.map((panellist) => (
                    <option key={panellist.id} value={panellist.id}>
                      {panellist.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("panellist_id")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`sk-rec-${interviewId}`}>Recommendation</Label>
                <select
                  id={`sk-rec-${interviewId}`}
                  name="recommendation"
                  defaultValue="yes"
                  className={selectClass}
                >
                  {RECOMMENDATION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("recommendation")} />
              </div>
            </div>

            <div className="grid gap-3 rounded-lg border p-3">
              {criteria.map((criterion) => (
                <div
                  key={criterion.id}
                  className="grid gap-2 sm:grid-cols-[1fr_7rem]"
                >
                  <div>
                    <Label htmlFor={`score_${criterion.id}`}>
                      {criterion.name}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {criterion.description ?? criterion.code} · weight{" "}
                      {criterion.weight} · out of {criterion.maxScore}
                    </p>
                    <Input
                      id={`comment_${criterion.id}`}
                      name={`comment_${criterion.id}`}
                      className="mt-1"
                      maxLength={300}
                      placeholder="Evidence (optional)"
                    />
                  </div>
                  <Input
                    id={`score_${criterion.id}`}
                    name={`score_${criterion.id}`}
                    type="number"
                    min={0}
                    max={criterion.maxScore}
                    step="0.01"
                    placeholder={`0–${criterion.maxScore}`}
                  />
                </div>
              ))}
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`sk-strengths-${interviewId}`}>Strengths</Label>
              <Textarea
                id={`sk-strengths-${interviewId}`}
                name="strengths"
                rows={2}
                maxLength={2000}
              />
              <FieldErrors errors={field("strengths")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`sk-concerns-${interviewId}`}>Concerns</Label>
              <Textarea
                id={`sk-concerns-${interviewId}`}
                name="concerns"
                rows={2}
                maxLength={2000}
              />
              <FieldErrors errors={field("concerns")} />
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Filing…" : "File scorecard"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Background checks
// ---------------------------------------------------------------------------

export interface CheckView {
  id: string;
  checkType: string;
  provider: string | null;
  status: string;
  outcomeNote: string | null;
}

export function RecordCheckDialog({
  applicationId,
  candidateLabel,
  check,
}: {
  applicationId: string;
  candidateLabel: string;
  check?: CheckView;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordBackgroundCheckAction(prev, formData);
    if (result.ok) {
      toast.success(check ? "Check updated." : "Check recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const domId = check ? `chk-${check.id}` : `chk-new-${applicationId}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          {check ? "Update" : "Record check"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {check ? "Update check" : "Record a background check"}
          </DialogTitle>
          <DialogDescription>
            {candidateLabel} — an adverse result has to be explained before it
            can be saved.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="application_id" value={applicationId} />
          {check ? (
            <input type="hidden" name="check_id" value={check.id} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-type`}>Check type</Label>
              <select
                id={`${domId}-type`}
                name="check_type"
                defaultValue={check?.checkType ?? "reference"}
                disabled={Boolean(check)}
                className={selectClass}
              >
                {CHECK_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {/* A disabled select submits nothing, so the type travels with
                  the form as a hidden field when editing. */}
              {check ? (
                <input type="hidden" name="check_type" value={check.checkType} />
              ) : null}
              <FieldErrors errors={field("check_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-status`}>Status</Label>
              <select
                id={`${domId}-status`}
                name="status"
                defaultValue={check?.status ?? "pending"}
                className={selectClass}
              >
                {CHECK_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("status")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`${domId}-provider`}>Provider</Label>
            <Input
              id={`${domId}-provider`}
              name="provider"
              maxLength={150}
              defaultValue={check?.provider ?? ""}
              placeholder="Who carried the check out"
            />
            <FieldErrors errors={field("provider")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${domId}-note`}>Outcome note</Label>
            <Textarea
              id={`${domId}-note`}
              name="outcome_note"
              rows={3}
              maxLength={1000}
              defaultValue={check?.outcomeNote ?? ""}
            />
            <FieldErrors errors={field("outcome_note")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : check ? "Update check" : "Record check"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

export interface OfferDefaults {
  applicationId: string;
  suggestedReference: string;
  jobTitle: string;
  employmentType: string;
  positionId: string | null;
  gradeId: string | null;
  departmentId: string | null;
  branchId: string | null;
  currencyCode: string | null;
  proposedStartDate: string | null;
}

export function CreateOfferDialog({
  defaults,
  candidateLabel,
}: {
  defaults: OfferDefaults;
  candidateLabel: string;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ offerId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createOfferAction(prev, formData);
    if (result.ok) {
      toast.success("Offer raised.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const domId = `offer-${defaults.applicationId}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Raise offer
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Raise an offer</DialogTitle>
          <DialogDescription>
            {candidateLabel} — you are recorded as the preparer, so the offer
            has to be approved by somebody else. Once issued, its salary, title
            and start date are frozen.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input
            type="hidden"
            name="application_id"
            value={defaults.applicationId}
          />
          <input
            type="hidden"
            name="position_id"
            value={defaults.positionId ?? ""}
          />
          <input type="hidden" name="grade_id" value={defaults.gradeId ?? ""} />
          <input
            type="hidden"
            name="department_id"
            value={defaults.departmentId ?? ""}
          />
          <input type="hidden" name="branch_id" value={defaults.branchId ?? ""} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-reference`}>Reference</Label>
              <Input
                id={`${domId}-reference`}
                name="reference"
                required
                minLength={3}
                maxLength={40}
                defaultValue={defaults.suggestedReference}
              />
              <FieldErrors errors={field("reference")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-title`}>Job title</Label>
              <Input
                id={`${domId}-title`}
                name="job_title"
                required
                maxLength={150}
                defaultValue={defaults.jobTitle}
              />
              <FieldErrors errors={field("job_title")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-employment`}>Employment type</Label>
              <select
                id={`${domId}-employment`}
                name="employment_type"
                defaultValue={defaults.employmentType}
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
              <Label htmlFor={`${domId}-salary`}>Basic salary</Label>
              <Input
                id={`${domId}-salary`}
                name="basic_salary"
                type="number"
                min={0}
                step="0.01"
              />
              <FieldErrors errors={field("basic_salary")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-currency`}>Currency</Label>
              <Input
                id={`${domId}-currency`}
                name="currency_code"
                maxLength={3}
                className="uppercase"
                defaultValue={defaults.currencyCode ?? ""}
              />
              <FieldErrors errors={field("currency_code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-frequency`}>Pay frequency</Label>
              <Input
                id={`${domId}-frequency`}
                name="pay_frequency"
                maxLength={30}
                placeholder="monthly"
              />
              <FieldErrors errors={field("pay_frequency")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-probation`}>Probation (months)</Label>
              <Input
                id={`${domId}-probation`}
                name="probation_months"
                type="number"
                min={0}
                max={24}
              />
              <FieldErrors errors={field("probation_months")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-start`}>Proposed start</Label>
              <Input
                id={`${domId}-start`}
                name="proposed_start_date"
                type="date"
                defaultValue={defaults.proposedStartDate ?? ""}
              />
              <FieldErrors errors={field("proposed_start_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-end`}>Contract end</Label>
              <Input id={`${domId}-end`} name="contract_end_date" type="date" />
              <FieldErrors errors={field("contract_end_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${domId}-expires`}>Offer expires</Label>
              <Input id={`${domId}-expires`} name="expires_on" type="date" />
              <FieldErrors errors={field("expires_on")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`${domId}-benefits`}>Benefits summary</Label>
            <Textarea
              id={`${domId}-benefits`}
              name="benefits_summary"
              rows={2}
              maxLength={2000}
            />
            <FieldErrors errors={field("benefits_summary")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${domId}-conditions`}>Conditions</Label>
            <Textarea
              id={`${domId}-conditions`}
              name="conditions"
              rows={2}
              maxLength={2000}
              placeholder="Subject to satisfactory references, for example…"
            />
            <FieldErrors errors={field("conditions")} />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id={`${domId}-submit`}
              name="submit_for_approval"
              defaultChecked
            />
            <Label htmlFor={`${domId}-submit`} className="font-normal">
              Send for approval now
            </Label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Raise offer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Offer lifecycle controls. Only the transitions the offer's current status
 * allows are rendered, and approval is only offered to approvers — the
 * database refuses an approval by the preparer regardless.
 */
export function OfferDecisionActions({
  offerId,
  status,
  canApprove,
  canManage,
}: {
  offerId: string;
  status: string;
  canApprove: boolean;
  canManage: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [noteOpen, setNoteOpen] = useState<null | "reject" | "decline" | "withdraw">(
    null,
  );
  const [note, setNote] = useState("");

  const run = (
    action: "approve" | "reject" | "issue" | "accept" | "decline" | "withdraw",
    successMessage: string,
    withNote?: string,
  ) => {
    startTransition(async () => {
      const result = await decideJobOfferAction(offerId, action, withNote);
      if (result.ok) {
        toast.success(successMessage);
        setNoteOpen(null);
        setNote("");
      } else {
        // Surfaced verbatim: the database refuses, for example, an approval
        // by the person who prepared the offer.
        toast.error(result.message);
      }
    });
  };

  const canApproveNow = canApprove && status === "pending_approval";
  const canIssue = canManage && status === "approved";
  const canRespond = canManage && status === "issued";
  const canWithdraw =
    canApprove &&
    ["draft", "pending_approval", "approved", "issued"].includes(status);

  if (!canApproveNow && !canIssue && !canRespond && !canWithdraw) return null;

  const noteLabels: Record<"reject" | "decline" | "withdraw", string> = {
    reject: "Send the offer back to draft",
    decline: "Record the candidate's decline",
    withdraw: "Withdraw the offer",
  };

  return (
    <div className="flex flex-wrap gap-2">
      {canApproveNow ? (
        <>
          <Button
            size="xs"
            disabled={pending}
            onClick={() => run("approve", "Offer approved.")}
          >
            {pending ? "Working…" : "Approve"}
          </Button>
          <Button
            variant="destructive"
            size="xs"
            disabled={pending}
            onClick={() => setNoteOpen("reject")}
          >
            Reject
          </Button>
        </>
      ) : null}

      {canIssue ? (
        <Button
          size="xs"
          disabled={pending}
          onClick={() => run("issue", "Offer issued — its terms are now frozen.")}
        >
          {pending ? "Working…" : "Issue to candidate"}
        </Button>
      ) : null}

      {canRespond ? (
        <>
          <Button
            size="xs"
            disabled={pending}
            onClick={() => run("accept", "Offer accepted.")}
          >
            {pending ? "Working…" : "Mark accepted"}
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={pending}
            onClick={() => setNoteOpen("decline")}
          >
            Mark declined
          </Button>
        </>
      ) : null}

      {canWithdraw ? (
        <Button
          variant="outline"
          size="xs"
          disabled={pending}
          onClick={() => setNoteOpen("withdraw")}
        >
          Withdraw
        </Button>
      ) : null}

      <Dialog
        open={noteOpen !== null}
        onOpenChange={(next) => {
          if (!next) setNoteOpen(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {noteOpen ? noteLabels[noteOpen] : "Record a reason"}
            </DialogTitle>
            <DialogDescription>
              The reason is stored against the offer and its audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`offer-note-${offerId}`}>Reason</Label>
            <Textarea
              id={`offer-note-${offerId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
          <DialogFooter>
            <Button
              variant={noteOpen === "reject" ? "destructive" : "default"}
              disabled={pending}
              onClick={() => {
                if (!noteOpen) return;
                const trimmed = note.trim();
                if (noteOpen !== "withdraw" && trimmed.length < 5) {
                  toast.error("Record a reason of at least 5 characters.");
                  return;
                }
                run(
                  noteOpen,
                  noteOpen === "reject"
                    ? "Offer sent back to draft."
                    : noteOpen === "decline"
                      ? "Decline recorded."
                      : "Offer withdrawn.",
                  trimmed || undefined,
                );
              }}
            >
              {pending ? "Working…" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Create the employee record from an accepted offer. The database performs
 * the whole conversion — employee, vacancy count and candidate link — in one
 * transaction, and refuses it without the employee creation permission.
 */
export function ConvertCandidateButton({
  applicationId,
}: {
  applicationId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs">Create employee record</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Convert this candidate to an employee?</DialogTitle>
          <DialogDescription>
            A draft employee record is created from the accepted offer, the
            filled count on the vacancy goes up, and the candidate record is
            linked to the new employee. Nothing is re-keyed. You will land on
            the employee record to complete it.
          </DialogDescription>
        </DialogHeader>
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
            onClick={() =>
              startTransition(async () => {
                const result = await convertCandidateAction(applicationId);
                if (result.ok) {
                  toast.success("Employee record created as a draft.");
                  setOpen(false);
                  router.push(`/employees/${result.data.employeeId}`);
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Converting…" : "Create employee record"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
