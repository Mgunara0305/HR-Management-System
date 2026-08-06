"use client";

import { useActionState, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { raiseGrievanceAction } from "@/domains/grievances/actions";
import { GRIEVANCE_CATEGORY_OPTIONS } from "@/domains/grievances/format";
import {
  openAnonymousReportAction,
  submitAnonymousReportAction,
  submitNamedReportAction,
} from "@/domains/whistleblowing/actions";
import {
  categoryLabel,
  formatDate,
  formatDateTime,
  REPORT_CATEGORY_OPTIONS,
  reportStatusStyle,
  type AnonymousReportView,
  type AnonymousSubmissionReceipt,
} from "@/domains/whistleblowing/format";
import type { ActionResult } from "@/lib/errors";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError, FormSuccess } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface DepartmentOption {
  id: string;
  name: string;
}

function errorsFor(state: ActionResult<unknown> | undefined, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}

function messageFor(state: ActionResult<unknown> | undefined) {
  return state && !state.ok ? state.message : undefined;
}

// ---------------------------------------------------------------------------
// 1. Raise a grievance
// ---------------------------------------------------------------------------

/**
 * A grievance about the employee's own treatment at work. It goes to HR under
 * the employee's name — there is no anonymous grievance, because a grievance
 * has to be investigated with the person who raised it.
 */
export function RaiseGrievanceForm({
  departments,
}: {
  departments: DepartmentOption[];
}) {
  const [done, setDone] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ grievanceId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await raiseGrievanceAction(prev, formData);
    if (result.ok) setDone(result.data.grievanceId);
    return result;
  }, undefined);

  if (done) {
    return (
      <div className="grid gap-3">
        <FormSuccess message="Your grievance has been recorded and is with HR." />
        <p className="text-sm text-muted-foreground">
          It appears in your list below with its reference. HR will acknowledge
          it and tell you who is handling it. The person your grievance is about
          has no access to it.
        </p>
        <div>
          <Button variant="outline" onClick={() => setDone(null)}>
            Raise another grievance
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={messageFor(state)} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="grievance-category">What is this about?</Label>
          <select
            id="grievance-category"
            name="category"
            defaultValue="other"
            className={SELECT_CLASS}
          >
            {GRIEVANCE_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <FieldErrors errors={errorsFor(state, "category")} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="grievance-department">
            Which team or department (optional)
          </Label>
          <select
            id="grievance-department"
            name="about_department_id"
            defaultValue=""
            className={SELECT_CLASS}
          >
            <option value="">Not about a particular team</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
          <FieldErrors errors={errorsFor(state, "about_department_id")} />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="grievance-summary">In one or two sentences</Label>
        <Input
          id="grievance-summary"
          name="summary"
          required
          minLength={10}
          maxLength={300}
          placeholder="What is happening, put briefly"
        />
        <FieldErrors errors={errorsFor(state, "summary")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="grievance-detail">What happened</Label>
        <Textarea
          id="grievance-detail"
          name="detail"
          rows={6}
          maxLength={8000}
          placeholder="Dates, what was said or done, who was there, anything you have already tried"
        />
        <p className="text-xs text-muted-foreground">
          Dates and examples help. Write as much or as little as you want to.
        </p>
        <FieldErrors errors={errorsFor(state, "detail")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="grievance-outcome">What would put this right?</Label>
        <Textarea
          id="grievance-outcome"
          name="desired_outcome"
          rows={3}
          maxLength={2000}
          placeholder="What you would like to happen"
        />
        <FieldErrors errors={errorsFor(state, "desired_outcome")} />
      </div>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Raise this grievance"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 2. Report a serious concern
// ---------------------------------------------------------------------------

type ConcernState =
  | { mode: "anonymous"; result: ActionResult<AnonymousSubmissionReceipt> }
  | { mode: "named"; result: ActionResult<{ reference: string }> }
  | undefined;

/**
 * A serious concern about wrongdoing, submitted anonymously or in the
 * reporter's own name.
 *
 * The anonymous route stores nothing that links the report to a person, so the
 * reference and access code shown afterwards are the only way back to it. They
 * are displayed once, on this page, and cannot be recovered from anywhere.
 */
export function ReportConcernForm({ companyId }: { companyId: string }) {
  const [mode, setMode] = useState<"anonymous" | "named">("anonymous");
  const [receipt, setReceipt] = useState<AnonymousSubmissionReceipt | null>(null);
  const [namedReference, setNamedReference] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [state, formAction, pending] = useActionState<ConcernState, FormData>(
    async (_prev, formData) => {
      const chosen = formData.get("mode") === "named" ? "named" : "anonymous";
      if (chosen === "named") {
        const result = await submitNamedReportAction(undefined, formData);
        if (result.ok) setNamedReference(result.data.reference);
        return { mode: "named", result };
      }
      const result = await submitAnonymousReportAction(undefined, formData);
      if (result.ok) setReceipt(result.data);
      return { mode: "anonymous", result };
    },
    undefined,
  );

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error(`${label} could not be copied. Please write it down.`);
    }
  };

  if (receipt) {
    return (
      <div className="grid gap-4">
        <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950">
          <div className="flex items-start gap-2">
            <KeyRound
              className="mt-0.5 size-5 shrink-0 text-amber-800 dark:text-amber-200"
              aria-hidden
            />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-amber-900 dark:text-amber-100">
                Write these down before you leave this page
              </h3>
              <p className="mt-1 text-sm text-amber-900 dark:text-amber-100">
                Your report has been recorded. Because it is anonymous, nothing
                connects it to you — not your name, not your account. These two
                lines are the only way to check on it or to read a reply. They
                are shown once and cannot be recovered by anyone, including the
                people handling the report.
              </p>
            </div>
          </div>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-amber-300 bg-background p-3 dark:border-amber-800">
              <dt className="text-xs text-muted-foreground">Reference</dt>
              <dd className="mt-1 flex items-center gap-2">
                <span className="font-mono text-lg font-semibold break-all">
                  {receipt.reference}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy reference"
                  onClick={() => copy(receipt.reference, "Reference")}
                >
                  <Copy className="size-4" aria-hidden />
                </Button>
              </dd>
            </div>
            <div className="rounded-md border border-amber-300 bg-background p-3 dark:border-amber-800">
              <dt className="text-xs text-muted-foreground">Access code</dt>
              <dd className="mt-1 flex items-center gap-2">
                <span className="font-mono text-lg font-semibold break-all">
                  {receipt.access_code}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy access code"
                  onClick={() => copy(receipt.access_code, "Access code")}
                >
                  <Copy className="size-4" aria-hidden />
                </Button>
              </dd>
            </div>
          </dl>

          <label className="mt-4 flex items-start gap-2 text-sm text-amber-900 dark:text-amber-100">
            <input
              type="checkbox"
              checked={saved}
              onChange={(event) => setSaved(event.target.checked)}
              className="mt-0.5 size-4 rounded border-input"
            />
            <span>
              I have written down the reference and the access code somewhere
              outside this system.
            </span>
          </label>
        </div>

        <div>
          <Button
            variant="outline"
            disabled={!saved}
            onClick={() => {
              setReceipt(null);
              setSaved(false);
            }}
          >
            Done
          </Button>
        </div>
      </div>
    );
  }

  if (namedReference) {
    return (
      <div className="grid gap-3">
        <FormSuccess
          message={`Your report has been recorded as ${namedReference}.`}
        />
        <p className="text-sm text-muted-foreground">
          It was lodged in your name, so the people handling it can come back to
          you directly. Reports are seen only by the small group who hold the
          whistleblowing permission.
        </p>
        <div>
          <Button variant="outline" onClick={() => setNamedReference(null)}>
            Report something else
          </Button>
        </div>
      </div>
    );
  }

  const failure = state && !state.result.ok ? state.result : undefined;

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={messageFor(failure)} />
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="mode" value={mode} />

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">How do you want to report?</legend>
        <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input
            type="radio"
            name="mode_choice"
            value="anonymous"
            checked={mode === "anonymous"}
            onChange={() => setMode("anonymous")}
            className="mt-0.5 size-4"
          />
          <span>
            <span className="font-medium">Anonymously.</span> Nothing linking the
            report to you is stored: no name, no account, no record that you
            opened this page. You will be given a reference and a one-time code,
            which are the only way to follow it up.
          </span>
        </label>
        <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input
            type="radio"
            name="mode_choice"
            value="named"
            checked={mode === "named"}
            onChange={() => setMode("named")}
            className="mt-0.5 size-4"
          />
          <span>
            <span className="font-medium">In my own name.</span> The people
            handling the report can come back to you with questions, and can tell
            you what happened without you having to keep a code.
          </span>
        </label>
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="report-category">What kind of concern is it?</Label>
        <select
          id="report-category"
          name="category"
          defaultValue="other"
          className={SELECT_CLASS}
        >
          {REPORT_CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldErrors errors={errorsFor(failure, "category")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="report-summary">In one or two sentences</Label>
        <Input
          id="report-summary"
          name="summary"
          required
          minLength={10}
          maxLength={300}
          placeholder="What you believe is happening"
        />
        <FieldErrors errors={errorsFor(failure, "summary")} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="report-detail">What you know</Label>
        <Textarea
          id="report-detail"
          name="detail"
          rows={6}
          maxLength={8000}
          placeholder="What you have seen or been told, when, and anything that would help someone look into it"
        />
        {mode === "anonymous" ? (
          <p className="text-xs text-muted-foreground">
            Anything you write here is kept. If you include details that only a
            few people could know, bear in mind what that might reveal about who
            wrote it.
          </p>
        ) : null}
        <FieldErrors errors={errorsFor(failure, "detail")} />
      </div>

      {mode === "named" ? (
        <div className="grid gap-2">
          <Label htmlFor="report-contact">
            How to reach you (optional)
          </Label>
          <Input
            id="report-contact"
            name="reporter_contact"
            maxLength={200}
            placeholder="A phone number or an email address you prefer"
          />
          <FieldErrors errors={errorsFor(failure, "reporter_contact")} />
        </div>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending
            ? "Sending…"
            : mode === "anonymous"
              ? "Send anonymously"
              : "Send in my name"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 3. Follow up an anonymous report
// ---------------------------------------------------------------------------

/**
 * Reach an anonymous report with its reference and code. The database returns
 * only what the reporter is meant to see; internal notes are excluded there,
 * not here.
 */
export function FollowUpForm() {
  // References and codes are issued in upper case, so the fields normalise as
  // you type rather than rejecting a correct code typed in lower case.
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const [state, formAction, pending] = useActionState<
    ActionResult<AnonymousReportView> | undefined,
    FormData
  >(async (prev, formData) => openAnonymousReportAction(prev, formData), undefined);

  const view = state?.ok ? state.data : null;
  const status = view ? reportStatusStyle(view.status) : null;

  return (
    <div className="grid gap-4">
      <form action={formAction} className="grid gap-4" noValidate>
        <FormError message={messageFor(state)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="followup-reference">Reference</Label>
            <Input
              id="followup-reference"
              name="reference"
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="WB-2026-XXXXXXXX"
              value={reference}
              onChange={(event) => setReference(event.target.value.toUpperCase())}
            />
            <FieldErrors errors={errorsFor(state, "reference")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="followup-code">Access code</Label>
            <Input
              id="followup-code"
              name="code"
              required
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <FieldErrors errors={errorsFor(state, "code")} />
          </div>
        </div>
        <div>
          <Button type="submit" variant="outline" disabled={pending}>
            {pending ? "Checking…" : "Open my report"}
          </Button>
        </div>
      </form>

      {view && status ? (
        <div className="grid gap-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold">{view.reference}</span>
            <StatusBadge
              status={view.status}
              label={status.label}
              tone={status.tone}
            />
            <span className="text-sm text-muted-foreground">
              {categoryLabel(view.category)} · received {formatDate(view.received_on)}
            </span>
          </div>

          <div>
            <p className="text-xs uppercase text-muted-foreground">
              What you reported
            </p>
            <p className="mt-0.5 text-sm">{view.summary}</p>
          </div>

          <div>
            <p className="text-xs uppercase text-muted-foreground">Outcome</p>
            <p className="mt-0.5 text-sm whitespace-pre-line">
              {view.outcome_summary ??
                "No outcome has been recorded yet. Check back with the same reference and code."}
            </p>
          </div>

          <div>
            <p className="text-xs uppercase text-muted-foreground">Messages</p>
            {view.messages.length === 0 ? (
              <p className="mt-0.5 text-sm text-muted-foreground">
                Nothing has been written to you yet.
              </p>
            ) : (
              <ol className="mt-2 grid gap-2">
                {view.messages.map((message, index) => (
                  <li
                    key={`${message.at}-${index}`}
                    className={`rounded-md border p-3 ${
                      message.direction === "to_reporter"
                        ? "bg-background"
                        : "border-sky-300 bg-sky-50 dark:border-sky-900 dark:bg-sky-950"
                    }`}
                  >
                    <p className="text-xs font-medium text-muted-foreground">
                      {message.direction === "to_reporter"
                        ? "From the people handling your report"
                        : "From you"}
                      <span className="ml-2 font-normal">
                        {formatDateTime(message.at)}
                      </span>
                    </p>
                    <p className="mt-1 text-sm whitespace-pre-line">{message.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            This is everything the report holds for you. Notes the handlers keep
            between themselves are not part of it.
          </p>
        </div>
      ) : null}
    </div>
  );
}
