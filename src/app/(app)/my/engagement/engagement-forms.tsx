"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, EyeOff, Lightbulb, Send, UserCheck } from "lucide-react";
import { toast } from "sonner";

import {
  submitSuggestionAction,
  submitSurveyResponseAction,
} from "@/domains/engagement/actions";
import { DETAIL_MIN } from "@/domains/engagement/format";
import type { ActionResult } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError, FormSuccess } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface SurveyQuestionView {
  id: string;
  order: number;
  question: string;
  questionType: string;
  scaleMin: number | null;
  scaleMax: number | null;
  scaleMinLabel: string | null;
  scaleMaxLabel: string | null;
  choices: string[];
  isRequired: boolean;
  mayIdentifyRespondent: boolean;
}

export interface SurveyView {
  id: string;
  title: string;
  description: string | null;
  isAnonymous: boolean;
  closesOn: string | null;
  questions: SurveyQuestionView[];
}

function fieldErrors(state: ActionResult | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function failureMessage(state: ActionResult | undefined) {
  return state && !state.ok ? state.message : undefined;
}

/**
 * The warning that goes on any question whose answer can identify whoever
 * wrote it. Anonymity is a property of the record, not of the prose: a survey
 * can store no respondent at all and somebody can still write "I am the only
 * person in the branch who does the banking run".
 */
function IdentifyWarning() {
  return (
    <p className="mt-1 flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        What you write here could identify you even though the survey records no
        name — describing your own situation is often enough. Say as much or as
        little as you are comfortable with.
      </span>
    </p>
  );
}

function ScaleQuestion({ question }: { question: SurveyQuestionView }) {
  const min = question.scaleMin ?? 1;
  const max = question.scaleMax ?? 5;
  const points: number[] = [];
  for (let value = min; value <= max; value += 1) points.push(value);

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      {question.scaleMinLabel ? (
        <span className="text-xs text-muted-foreground">{question.scaleMinLabel}</span>
      ) : null}
      {points.map((point) => (
        <label
          key={point}
          htmlFor={`answer_${question.id}_${point}`}
          className="flex items-center gap-1.5 text-sm"
        >
          <input
            id={`answer_${question.id}_${point}`}
            type="radio"
            name={`answer_${question.id}`}
            value={point}
            required={question.isRequired}
            className="size-4"
          />
          {point}
        </label>
      ))}
      {question.scaleMaxLabel ? (
        <span className="text-xs text-muted-foreground">{question.scaleMaxLabel}</span>
      ) : null}
    </div>
  );
}

function ChoiceQuestion({ question }: { question: SurveyQuestionView }) {
  const multiple = question.questionType === "multiple_choice";
  const options =
    question.questionType === "yes_no" ? ["Yes", "No"] : question.choices;

  return (
    <div className="mt-2 grid gap-1.5">
      {options.map((option) => (
        <label
          key={option}
          htmlFor={`answer_${question.id}_${option}`}
          className="flex items-center gap-2 text-sm"
        >
          <input
            id={`answer_${question.id}_${option}`}
            type={multiple ? "checkbox" : "radio"}
            name={`answer_${question.id}`}
            value={option}
            required={question.isRequired && !multiple}
            className="size-4"
          />
          {option}
        </label>
      ))}
    </div>
  );
}

/**
 * Answer a survey.
 *
 * When the survey is anonymous the form says so plainly and without hedging,
 * because it is true: no employee id is sent with the response and the
 * database refuses to store one. The only things stored alongside the answers
 * are the attributes the survey declared, and those are used to group results
 * that the database withholds whenever a group is too small.
 */
export function SurveyResponseForm({ survey }: { survey: SurveyView }) {
  const [done, setDone] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await submitSurveyResponseAction(prev, formData);
    if (result.ok) {
      toast.success("Thank you — your response has been recorded.");
      setDone(true);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  if (done) {
    return (
      <FormSuccess
        message={
          survey.isAnonymous
            ? "Your response has been recorded. It carries no link to you, so it cannot be shown to you again or withdrawn."
            : "Your response has been recorded."
        }
      />
    );
  }

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={failureMessage(state)} />
      <input type="hidden" name="survey_id" value={survey.id} />

      <div
        className={
          survey.isAnonymous
            ? "flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-sm dark:border-emerald-900 dark:bg-emerald-950/40"
            : "flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm"
        }
      >
        {survey.isAnonymous ? (
          <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
        ) : (
          <UserCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        )}
        <span>
          {survey.isAnonymous ? (
            <>
              <strong>This response cannot be traced back to you.</strong> No
              record of who answered is stored — the database will not accept
              one. Nobody, including HR and whoever set the survey up, can find
              out how you answered. Results are only ever reported for groups
              big enough that no individual can be picked out of them.
            </>
          ) : (
            <>
              <strong>This survey records who answered.</strong> Your response is
              stored against your employee record, and whoever runs engagement
              can see it is yours.
            </>
          )}
        </span>
      </div>

      <ol className="grid gap-4">
        {survey.questions.map((question) => (
          <li key={question.id} className="rounded-lg border p-3">
            <Label
              htmlFor={
                question.questionType === "free_text"
                  ? `answer_${question.id}`
                  : undefined
              }
              className="text-sm font-medium"
            >
              {question.order}. {question.question}
              {question.isRequired ? null : (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  optional
                </span>
              )}
            </Label>

            {question.questionType === "scale" ? (
              <ScaleQuestion question={question} />
            ) : question.questionType === "free_text" ? (
              <Textarea
                id={`answer_${question.id}`}
                name={`answer_${question.id}`}
                rows={4}
                maxLength={8000}
                required={question.isRequired}
                className="mt-2"
                placeholder="In your own words."
              />
            ) : (
              <ChoiceQuestion question={question} />
            )}

            {question.mayIdentifyRespondent && survey.isAnonymous ? (
              <IdentifyWarning />
            ) : null}
            <FieldErrors
              className="mt-1"
              errors={fieldErrors(state, `answer_${question.id}`)}
            />
          </li>
        ))}
      </ol>

      <div>
        <Button type="submit" disabled={pending}>
          <Send className="size-4" aria-hidden />
          {pending ? "Sending…" : "Send my response"}
        </Button>
      </div>
    </form>
  );
}

/**
 * The suggestion box, with both routes on it.
 *
 * Named goes on the record with your name and can be answered to you directly.
 * Anonymous records nothing about who sent it — the database refuses a
 * submitter on an anonymous suggestion — which also means nobody can come back
 * to you about it.
 */
export function SuggestionBox({
  companyId,
  hasEmployeeRecord,
}: {
  companyId: string;
  hasEmployeeRecord: boolean;
}) {
  const [anonymous, setAnonymous] = useState(!hasEmployeeRecord);
  const [reference, setReference] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ reference: string | null }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await submitSuggestionAction(prev, formData);
    if (result.ok) {
      toast.success("Thank you — your suggestion has been recorded.");
      setReference(result.data.reference ?? "recorded");
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const errors = state && !state.ok ? state.fieldErrors : undefined;

  if (reference) {
    return (
      <FormSuccess
        message={
          anonymous
            ? `Recorded${reference === "recorded" ? "" : ` as ${reference}`}. Nothing about who sent it was stored, so nobody can come back to you about it — the answer will be published with the rest.`
            : `Recorded${reference === "recorded" ? "" : ` as ${reference}`}. It is on the record in your name, and whoever reviews it can answer you directly.`
        }
      />
    );
  }

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={state && !state.ok ? state.message : undefined} />
      <input type="hidden" name="company_id" value={companyId} />
      {anonymous ? <input type="hidden" name="is_anonymous" value="on" /> : null}

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">How do you want to send it?</legend>
        <label htmlFor="suggestion-named" className="flex items-start gap-2 text-sm">
          <input
            id="suggestion-named"
            type="radio"
            name="route"
            checked={!anonymous}
            disabled={!hasEmployeeRecord}
            onChange={() => setAnonymous(false)}
            className="mt-0.5 size-4"
          />
          <span>
            <span className="font-medium">In my own name</span>
            <span className="block text-xs text-muted-foreground">
              {hasEmployeeRecord
                ? "Whoever reviews it can answer you directly, and you can see what was decided."
                : "Not available: no employee record is linked to your account."}
            </span>
          </span>
        </label>
        <label htmlFor="suggestion-anonymous" className="flex items-start gap-2 text-sm">
          <input
            id="suggestion-anonymous"
            type="radio"
            name="route"
            checked={anonymous}
            onChange={() => setAnonymous(true)}
            className="mt-0.5 size-4"
          />
          <span>
            <span className="font-medium">Anonymously</span>
            <span className="block text-xs text-muted-foreground">
              Nothing about who sent it is stored — the database refuses to
              record a sender on an anonymous suggestion. Nobody can come back
              to you, and you will not see it listed as yours.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="suggestion-title">The idea, in a line</Label>
        <Input
          id="suggestion-title"
          name="title"
          required
          minLength={5}
          maxLength={200}
          placeholder="Put the stock list on the tablet instead of paper"
        />
        <FieldErrors errors={errors?.title} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="suggestion-detail">
          What is wrong now, and what would be better{" "}
          <span className="text-muted-foreground">
            (at least {DETAIL_MIN} characters)
          </span>
        </Label>
        <Textarea
          id="suggestion-detail"
          name="detail"
          rows={5}
          required
          minLength={DETAIL_MIN}
          maxLength={8000}
          placeholder="The paper list is out of date by mid-morning and we double-count items."
        />
        {anonymous ? (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Describing your own job in detail can identify you even though no
            name is stored.
          </p>
        ) : null}
        <FieldErrors errors={errors?.detail} />
      </div>

      <div className="grid gap-2 sm:max-w-xs">
        <Label htmlFor="suggestion-category">What is it about? (optional)</Label>
        <select
          id="suggestion-category"
          name="category"
          defaultValue=""
          className={SELECT_CLASS}
        >
          <option value="">Not sure</option>
          <option value="operations">How we do the work</option>
          <option value="safety">Safety</option>
          <option value="cost">Cost and waste</option>
          <option value="people">People and working conditions</option>
          <option value="customer">Customers</option>
          <option value="other">Something else</option>
        </select>
        <FieldErrors errors={errors?.category} />
      </div>

      <div>
        <Button type="submit" disabled={pending}>
          <Lightbulb className="size-4" aria-hidden />
          {pending ? "Sending…" : anonymous ? "Send anonymously" : "Send in my name"}
        </Button>
      </div>
    </form>
  );
}
