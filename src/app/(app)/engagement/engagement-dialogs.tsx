"use client";

import { useActionState, useState, useTransition } from "react";
import { Award, ClipboardList, Gift, Plus, Settings2 } from "lucide-react";
import { toast } from "sonner";

import {
  addSurveyQuestionAction,
  createSurveyAction,
  giveRecognitionAction,
  reviewSuggestionAction,
  saveRecognitionTypeAction,
  setSurveyStatusAction,
} from "@/domains/engagement/actions";
import {
  MINIMUM_RESPONSES_FLOOR,
  QUESTION_TYPE_OPTIONS,
  REASON_MIN,
  SUGGESTION_DECISION_OPTIONS,
  SURVEY_TYPE_OPTIONS,
} from "@/domains/engagement/format";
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
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface EmployeeOption {
  id: string;
  name: string;
  employeeNumber: string | null;
}

export interface RecognitionTypeOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  hasMonetaryValue: boolean;
  defaultAmount: number | null;
  currencyCode: string | null;
  requiresApproval: boolean;
  isArchived: boolean;
}

export interface SuggestionSummary {
  id: string;
  reference: string | null;
  title: string;
  status: string;
  isAnonymous: boolean;
}

/** Shared wrapper: run a form action, toast on success, close the dialog. */
function useDialogForm(
  action: (
    prev: ActionResult | undefined,
    formData: FormData,
  ) => Promise<ActionResult>,
  successMessage: string,
  close: () => void,
) {
  return useActionState<ActionResult | undefined, FormData>(
    async (prev, formData) => {
      const result = await action(prev, formData);
      if (result.ok) {
        toast.success(successMessage);
        close();
      } else {
        // Database refusals — self-nomination, an unapproved payment — reach
        // the user in the database's own words.
        toast.error(result.message);
      }
      return result;
    },
    undefined,
  );
}

function fieldErrors(state: ActionResult | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function failureMessage(state: ActionResult | undefined) {
  return state && !state.ok ? state.message : undefined;
}

// ---------------------------------------------------------------------------
// Surveys
// ---------------------------------------------------------------------------

/**
 * Create a survey.
 *
 * The two decisions that matter are taken here and cannot be revisited later
 * without starting again: whether responses are anonymous, and which
 * attributes may be captured on a response. A response never carries anything
 * that was not ticked, so results cannot be sliced afterwards into groups
 * small enough to identify somebody.
 */
export function CreateSurveyDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [anonymous, setAnonymous] = useState(true);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ surveyId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createSurveyAction(prev, formData);
    if (result.ok) {
      toast.success("Survey created as a draft. Add its questions, then open it.");
      setOpen(false);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const errors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New survey
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create a survey</DialogTitle>
          <DialogDescription>
            A survey starts as a draft. Add its questions, then open it — the
            database only accepts responses while it is open.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={state && !state.ok ? state.message : undefined} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <div className="grid gap-2">
              <Label htmlFor="survey-code">Code</Label>
              <Input
                id="survey-code"
                name="code"
                required
                minLength={2}
                maxLength={40}
                placeholder="ENG-2027-H1"
              />
              <FieldErrors errors={errors?.code} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="survey-title">Title</Label>
              <Input
                id="survey-title"
                name="title"
                required
                minLength={5}
                maxLength={200}
                placeholder="How it is working here"
              />
              <FieldErrors errors={errors?.title} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="survey-description">
              What people are told about it (optional)
            </Label>
            <Textarea
              id="survey-description"
              name="description"
              rows={2}
              maxLength={1000}
              placeholder="A short anonymous survey about how work is going."
            />
            <FieldErrors errors={errors?.description} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="survey-purpose">
              What it is for, internally (optional)
            </Label>
            <Textarea
              id="survey-purpose"
              name="purpose"
              rows={2}
              maxLength={1000}
            />
            <FieldErrors errors={errors?.purpose} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="survey-type">Kind</Label>
              <select
                id="survey-type"
                name="survey_type"
                defaultValue="engagement"
                className={SELECT_CLASS}
              >
                {SURVEY_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={errors?.survey_type} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="survey-opens">Opens on (optional)</Label>
              <Input id="survey-opens" name="opens_on" type="date" />
              <FieldErrors errors={errors?.opens_on} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="survey-closes">Closes on (optional)</Label>
              <Input id="survey-closes" name="closes_on" type="date" />
              <FieldErrors errors={errors?.closes_on} />
            </div>
          </div>

          <fieldset className="grid gap-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Anonymity</legend>
            <div className="flex items-start gap-2">
              <input
                id="survey-anonymous"
                name="is_anonymous"
                type="checkbox"
                checked={anonymous}
                onChange={(event) => setAnonymous(event.target.checked)}
                className="mt-0.5 size-4 rounded border-input"
              />
              <Label htmlFor="survey-anonymous" className="font-normal">
                Responses are anonymous
                <span className="block text-xs text-muted-foreground">
                  No respondent is stored at all. The database refuses to record
                  one, so this cannot be undone later by an import or a fix.
                </span>
              </Label>
            </div>

            <div className="grid gap-2 sm:max-w-xs">
              <Label htmlFor="survey-minimum">
                Withhold results for any group smaller than
              </Label>
              <Input
                id="survey-minimum"
                name="minimum_responses_to_report"
                type="number"
                min={MINIMUM_RESPONSES_FLOOR}
                max={500}
                step={1}
                required
                defaultValue={5}
              />
              <p className="text-xs text-muted-foreground">
                Below {MINIMUM_RESPONSES_FLOOR} the database will not accept a
                threshold: a group that small identifies the people in it.
              </p>
              <FieldErrors errors={errors?.minimum_responses_to_report} />
            </div>

            <div className="grid gap-2">
              <p className="text-sm font-medium">Report results split by</p>
              <p className="text-xs text-muted-foreground">
                Only what is ticked here is ever captured on a response.
                Everything else is discarded by the database, so it can never be
                used to narrow a group down to one person.
              </p>
              {[
                { name: "report_by_department", label: "Department" },
                { name: "report_by_grade", label: "Grade" },
                { name: "report_by_branch", label: "Branch" },
                { name: "report_by_tenure", label: "Length of service (banded)" },
              ].map((attribute) => (
                <div key={attribute.name} className="flex items-center gap-2">
                  <input
                    id={`survey-${attribute.name}`}
                    name={attribute.name}
                    type="checkbox"
                    className="size-4 rounded border-input"
                  />
                  <Label
                    htmlFor={`survey-${attribute.name}`}
                    className="font-normal"
                  >
                    {attribute.label}
                  </Label>
                </div>
              ))}
            </div>
          </fieldset>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create draft"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add a question. Only offered while the survey is still a draft. */
export function AddQuestionDialog({ surveyId }: { surveyId: string }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("scale");
  const [state, formAction, pending] = useDialogForm(
    addSurveyQuestionAction,
    "Question added.",
    () => setOpen(false),
  );

  const isScale = type === "scale";
  const needsChoices = type === "single_choice" || type === "multiple_choice";
  const isFreeText = type === "free_text";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus className="size-4" aria-hidden />
          Add a question
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a question</DialogTitle>
          <DialogDescription>
            Questions can only be changed while the survey is a draft. Once
            people have answered, changing a question would make the answers
            already given mean something else.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="survey_id" value={surveyId} />

          <div className="grid gap-2">
            <Label htmlFor={`q-text-${surveyId}`}>Question</Label>
            <Textarea
              id={`q-text-${surveyId}`}
              name="question"
              rows={2}
              required
              minLength={5}
              maxLength={500}
              placeholder="I understand what is expected of me at work."
            />
            <FieldErrors errors={fieldErrors(state, "question")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`q-type-${surveyId}`}>Kind of answer</Label>
            <select
              id={`q-type-${surveyId}`}
              name="question_type"
              value={type}
              onChange={(event) => setType(event.target.value)}
              className={SELECT_CLASS}
            >
              {QUESTION_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={fieldErrors(state, "question_type")} />
          </div>

          {isScale ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`q-min-${surveyId}`}>Lowest value</Label>
                <Input
                  id={`q-min-${surveyId}`}
                  name="scale_min"
                  type="number"
                  min={0}
                  max={100}
                  defaultValue={1}
                />
                <Input
                  name="scale_min_label"
                  maxLength={120}
                  placeholder="Strongly disagree"
                  aria-label="Label for the lowest value"
                />
                <FieldErrors errors={fieldErrors(state, "scale_min")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`q-max-${surveyId}`}>Highest value</Label>
                <Input
                  id={`q-max-${surveyId}`}
                  name="scale_max"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={5}
                />
                <Input
                  name="scale_max_label"
                  maxLength={120}
                  placeholder="Strongly agree"
                  aria-label="Label for the highest value"
                />
                <FieldErrors errors={fieldErrors(state, "scale_max")} />
              </div>
            </div>
          ) : null}

          {needsChoices ? (
            <div className="grid gap-2">
              <Label htmlFor={`q-choices-${surveyId}`}>Choices, one per line</Label>
              <Textarea
                id={`q-choices-${surveyId}`}
                name="choices"
                rows={4}
                maxLength={2000}
                placeholder={"Yes\nNo\nNot sure"}
              />
              <FieldErrors errors={fieldErrors(state, "choices")} />
            </div>
          ) : null}

          <div className="grid gap-2">
            <div className="flex items-center gap-2">
              <input
                id={`q-required-${surveyId}`}
                name="is_required"
                type="checkbox"
                defaultChecked
                className="size-4 rounded border-input"
              />
              <Label htmlFor={`q-required-${surveyId}`} className="font-normal">
                It has to be answered
              </Label>
            </div>
            <div className="flex items-start gap-2">
              <input
                id={`q-identify-${surveyId}`}
                name="may_identify_respondent"
                type="checkbox"
                defaultChecked={isFreeText}
                disabled={isFreeText}
                className="mt-0.5 size-4 rounded border-input"
              />
              <Label htmlFor={`q-identify-${surveyId}`} className="font-normal">
                An answer to this could identify whoever wrote it
                <span className="block text-xs text-muted-foreground">
                  {isFreeText
                    ? "Always true of free text — people describe their own situation — so it is set for you and cannot be turned off."
                    : "Tick this for anything that invites somebody to describe their own circumstances."}
                </span>
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add question"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Open a draft survey for responses, or close an open one. */
export function SurveyStatusButtons({
  surveyId,
  status,
}: {
  surveyId: string;
  status: string;
}) {
  const [pending, startTransition] = useTransition();

  const change = (next: "open" | "closed", message: string) => {
    startTransition(async () => {
      const result = await setSurveyStatusAction(surveyId, next);
      if (result.ok) toast.success(message);
      else toast.error(result.message);
    });
  };

  if (status === "open") {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          change("closed", "Survey closed. No further response will be accepted.")
        }
      >
        {pending ? "Working…" : "Close the survey"}
      </Button>
    );
  }
  if (status === "draft" || status === "closed") {
    return (
      <Button
        size="sm"
        disabled={pending}
        onClick={() => change("open", "Survey open for responses.")}
      >
        {pending ? "Working…" : status === "closed" ? "Reopen" : "Open for responses"}
      </Button>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

/** Decide what is happening to a suggestion, and say why. */
export function ReviewSuggestionDialog({
  suggestion,
}: {
  suggestion: SuggestionSummary;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(suggestion.status);
  const [state, formAction, pending] = useDialogForm(
    reviewSuggestionAction,
    "Suggestion updated.",
    () => setOpen(false),
  );

  const chosen = SUGGESTION_DECISION_OPTIONS.find(
    (option) => option.value === status,
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <ClipboardList className="size-4" aria-hidden />
          Review
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{suggestion.title}</DialogTitle>
          <DialogDescription>
            {suggestion.reference ? `${suggestion.reference} · ` : ""}
            {suggestion.isAnonymous
              ? "Made anonymously — there is nobody to reply to, so the response is what everyone else sees."
              : "Made in somebody's own name — they can read your response."}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="suggestion_id" value={suggestion.id} />

          <div className="grid gap-2">
            <Label htmlFor={`sug-status-${suggestion.id}`}>Where it has got to</Label>
            <select
              id={`sug-status-${suggestion.id}`}
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={SELECT_CLASS}
            >
              {SUGGESTION_DECISION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {chosen ? (
              <p className="text-xs text-muted-foreground">{chosen.description}</p>
            ) : null}
            <FieldErrors errors={fieldErrors(state, "status")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`sug-response-${suggestion.id}`}>
              What is happening with it{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id={`sug-response-${suggestion.id}`}
              name="response"
              rows={4}
              required
              minLength={REASON_MIN}
              maxLength={4000}
              placeholder="Somebody took the trouble to write this. A decision without a reason is what kills a suggestion scheme."
            />
            <FieldErrors errors={fieldErrors(state, "response")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`sug-benefit-${suggestion.id}`}>
                What it is worth (optional)
              </Label>
              <Input
                id={`sug-benefit-${suggestion.id}`}
                name="estimated_benefit"
                maxLength={500}
                placeholder="Around two hours a day of double counting"
              />
              <FieldErrors errors={fieldErrors(state, "estimated_benefit")} />
            </div>
            {status === "implemented" ? (
              <div className="grid gap-2">
                <Label htmlFor={`sug-date-${suggestion.id}`}>Done on</Label>
                <Input
                  id={`sug-date-${suggestion.id}`}
                  name="implemented_on"
                  type="date"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                />
                <FieldErrors errors={fieldErrors(state, "implemented_on")} />
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record decision"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Recognition
// ---------------------------------------------------------------------------

/** Create or amend a kind of recognition. */
export function RecognitionTypeDialog({
  companyId,
  type,
}: {
  companyId: string;
  type?: RecognitionTypeOption;
}) {
  const [open, setOpen] = useState(false);
  const [carriesMoney, setCarriesMoney] = useState(type?.hasMonetaryValue ?? false);
  const [state, formAction, pending] = useDialogForm(
    saveRecognitionTypeAction,
    type ? "Award updated." : "Award created.",
    () => setOpen(false),
  );

  const suffix = type?.id ?? "new";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={type ? "xs" : "sm"}>
          {type ? (
            "Edit"
          ) : (
            <>
              <Settings2 className="size-4" aria-hidden />
              Add a kind of recognition
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {type ? `Edit ${type.name}` : "Add a kind of recognition"}
          </DialogTitle>
          <DialogDescription>
            Recognition that carries a payment is payroll&apos;s business as
            well as HR&apos;s. Whether it needs approving before it is awarded
            is set here, and the database enforces it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="company_id" value={companyId} />
          {type ? <input type="hidden" name="type_id" value={type.id} /> : null}

          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <div className="grid gap-2">
              <Label htmlFor={`rt-code-${suffix}`}>Code</Label>
              <Input
                id={`rt-code-${suffix}`}
                name="code"
                required
                minLength={2}
                maxLength={30}
                defaultValue={type?.code ?? ""}
                placeholder="THANKS"
              />
              <FieldErrors errors={fieldErrors(state, "code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`rt-name-${suffix}`}>Name</Label>
              <Input
                id={`rt-name-${suffix}`}
                name="name"
                required
                minLength={2}
                maxLength={120}
                defaultValue={type?.name ?? ""}
                placeholder="Thank you"
              />
              <FieldErrors errors={fieldErrors(state, "name")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`rt-desc-${suffix}`}>Description (optional)</Label>
            <Textarea
              id={`rt-desc-${suffix}`}
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={type?.description ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "description")} />
          </div>

          <div className="flex items-center gap-2">
            <input
              id={`rt-money-${suffix}`}
              name="has_monetary_value"
              type="checkbox"
              checked={carriesMoney}
              onChange={(event) => setCarriesMoney(event.target.checked)}
              className="size-4 rounded border-input"
            />
            <Label htmlFor={`rt-money-${suffix}`} className="font-normal">
              This award carries a payment
            </Label>
          </div>

          {carriesMoney ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`rt-amount-${suffix}`}>Usual amount</Label>
                <Input
                  id={`rt-amount-${suffix}`}
                  name="default_amount"
                  type="number"
                  min={0}
                  step="0.01"
                  defaultValue={type?.defaultAmount ?? ""}
                />
                <FieldErrors errors={fieldErrors(state, "default_amount")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`rt-currency-${suffix}`}>Currency</Label>
                <Input
                  id={`rt-currency-${suffix}`}
                  name="currency_code"
                  maxLength={3}
                  defaultValue={type?.currencyCode ?? ""}
                  placeholder="USD"
                />
                <FieldErrors errors={fieldErrors(state, "currency_code")} />
              </div>
            </div>
          ) : null}

          <div className="grid gap-2">
            <div className="flex items-start gap-2">
              <input
                id={`rt-approval-${suffix}`}
                name="requires_approval"
                type="checkbox"
                defaultChecked={type?.requiresApproval ?? false}
                className="mt-0.5 size-4 rounded border-input"
              />
              <Label htmlFor={`rt-approval-${suffix}`} className="font-normal">
                It has to be approved before it is awarded
                <span className="block text-xs text-muted-foreground">
                  With a payment attached, the database refuses to record an
                  award as given until the payment has been approved.
                </span>
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                id={`rt-archived-${suffix}`}
                name="is_archived"
                type="checkbox"
                defaultChecked={type?.isArchived ?? false}
                className="size-4 rounded border-input"
              />
              <Label htmlFor={`rt-archived-${suffix}`} className="font-normal">
                Archived — no longer offered
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : type ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Give recognition, or nominate somebody for it.
 *
 * Whoever runs engagement awards; everybody else nominates, and the nomination
 * is recorded in their own name because the database accepts it on no other
 * terms. Nobody can put themselves forward — that refusal comes from the
 * database and is shown in its words.
 */
export function GiveRecognitionDialog({
  companyId,
  employees,
  types,
  canAward,
}: {
  companyId: string;
  employees: EmployeeOption[];
  types: RecognitionTypeOption[];
  canAward: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typeId, setTypeId] = useState("");
  const [state, formAction, pending] = useDialogForm(
    giveRecognitionAction,
    canAward ? "Recognition recorded." : "Nomination sent to HR.",
    () => {
      setOpen(false);
      setTypeId("");
    },
  );

  const available = types.filter((type) => !type.isArchived);
  const chosen = available.find((type) => type.id === typeId);
  const carriesPayment = canAward && (chosen?.hasMonetaryValue ?? false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Gift className="size-4" aria-hidden />
          {canAward ? "Give recognition" : "Nominate a colleague"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {canAward ? "Give recognition" : "Nominate a colleague"}
          </DialogTitle>
          <DialogDescription>
            {canAward
              ? "Recorded as given. If it carries a payment, the payment has to be approved first — the database will not record it otherwise."
              : "Your nomination goes to HR in your name. You cannot nominate yourself; the database refuses it."}
          </DialogDescription>
        </DialogHeader>
        {available.length === 0 || employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {available.length === 0
              ? "No kind of recognition is set up for this company yet."
              : "No colleague is visible to your account here."}
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failureMessage(state)} />
            <input type="hidden" name="company_id" value={companyId} />

            <div className="grid gap-2">
              <Label htmlFor="rec-employee">Who</Label>
              <select
                id="rec-employee"
                name="employee_id"
                required
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose a colleague…
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                    {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                  </option>
                ))}
              </select>
              <FieldErrors errors={fieldErrors(state, "employee_id")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="rec-type">Kind of recognition</Label>
              <select
                id="rec-type"
                name="recognition_type_id"
                required
                value={typeId}
                onChange={(event) => setTypeId(event.target.value)}
                className={SELECT_CLASS}
              >
                <option value="" disabled>
                  Choose…
                </option>
                {available.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                    {type.hasMonetaryValue ? " (carries a payment)" : ""}
                  </option>
                ))}
              </select>
              {chosen?.description ? (
                <p className="text-xs text-muted-foreground">{chosen.description}</p>
              ) : null}
              <FieldErrors errors={fieldErrors(state, "recognition_type_id")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="rec-reason">
                What they did{" "}
                <span className="text-muted-foreground">
                  (at least {REASON_MIN} characters)
                </span>
              </Label>
              <Textarea
                id="rec-reason"
                name="reason"
                rows={4}
                required
                minLength={REASON_MIN}
                maxLength={2000}
                placeholder="Stayed late to help close the branch safely after the power cut."
              />
              <FieldErrors errors={fieldErrors(state, "reason")} />
            </div>

            {canAward ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="rec-date">Awarded on</Label>
                  <Input
                    id="rec-date"
                    name="awarded_on"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                  />
                  <FieldErrors errors={fieldErrors(state, "awarded_on")} />
                </div>
                {carriesPayment ? (
                  <div className="grid gap-2">
                    <Label htmlFor="rec-amount">
                      Amount {chosen?.currencyCode ? `(${chosen.currencyCode})` : ""}
                    </Label>
                    <Input
                      id="rec-amount"
                      name="monetary_amount"
                      type="number"
                      min={0}
                      step="0.01"
                      defaultValue={chosen?.defaultAmount ?? ""}
                    />
                    <FieldErrors errors={fieldErrors(state, "monetary_amount")} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {carriesPayment ? (
              <div className="grid gap-2 rounded-md border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/40">
                <p className="text-sm">
                  This award carries a payment.
                  {chosen?.requiresApproval
                    ? " It has to be approved before it can be recorded as given — leave the box below unticked and the database will refuse it, in those words."
                    : " It does not need separate approval."}
                </p>
                {chosen?.requiresApproval ? (
                  <div className="flex items-start gap-2">
                    <input
                      id="rec-approve"
                      name="approve_payment"
                      type="checkbox"
                      className="mt-0.5 size-4 rounded border-input"
                    />
                    <Label htmlFor="rec-approve" className="font-normal">
                      I approve the payment attached to this award
                    </Label>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex items-start gap-2">
              <input
                id="rec-public"
                name="is_public"
                type="checkbox"
                defaultChecked
                className="mt-0.5 size-4 rounded border-input"
              />
              <Label htmlFor="rec-public" className="font-normal">
                Show this on the recognition wall
                <span className="block text-xs text-muted-foreground">
                  Untick it and only the person recognised, and whoever runs
                  engagement, can see it.
                </span>
              </Label>
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                <Award className="size-4" aria-hidden />
                {pending ? "Saving…" : canAward ? "Record it" : "Send nomination"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
