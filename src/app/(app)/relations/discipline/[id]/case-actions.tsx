"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  addAllegationAction,
  addInvestigationEvidenceAction,
  assignCaseRolesAction,
  completeInvestigationAction,
  decideAppealAction,
  imposeSanctionAction,
  lodgeAppealAction,
  recordAllegationFindingAction,
  recordAllegationNotifiedAction,
  recordAllegationResponseAction,
  recordHearingNoticeAction,
  recordHearingOutcomeAction,
  scheduleHearingAction,
  setCaseStageAction,
  startInvestigationAction,
} from "@/domains/discipline/actions";
import {
  ABSENCE_JUSTIFICATION_MIN,
  APPEAL_OUTCOME_OPTIONS,
  APPEAL_REASON_MIN,
  CASE_STAGE_OPTIONS,
  EVIDENCE_TYPE_OPTIONS,
  FINDING_OPTIONS,
  NOTIFICATION_METHOD_OPTIONS,
  RECOMMENDATION_OPTIONS,
  nowLocalIso,
  plural,
  todayIso,
} from "@/domains/discipline/format";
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

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface PersonOption {
  id: string;
  label: string;
}

export interface PolicyVersionOption {
  id: string;
  label: string;
}

export interface SanctionTypeOption {
  id: string;
  name: string;
  requiresHearing: boolean;
  endsEmployment: boolean;
  defaultValidityMonths: number | null;
}

export interface HearingOption {
  id: string;
  label: string;
}

export interface SanctionOption {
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

/** A date and time the user reads in their own zone, posted as a UTC instant. */
function DateTimeField({
  id,
  name,
  label,
  help,
  defaultLocal = "",
  required = false,
}: {
  id: string;
  name: string;
  label: string;
  help?: string;
  defaultLocal?: string;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultLocal);
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="datetime-local"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        required={required}
      />
      <input type="hidden" name={name} value={toUtcIso(value)} />
      {help ? <p className="text-xs text-muted-foreground">{help}</p> : null}
    </div>
  );
}

function PersonSelect({
  id,
  name,
  label,
  people,
  defaultValue,
  emptyLabel = "Nobody recorded",
  help,
}: {
  id: string;
  name: string;
  label: string;
  people: PersonOption[];
  defaultValue?: string | null;
  emptyLabel?: string;
  help?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue ?? ""}
        className={SELECT_CLASS}
      >
        <option value="">{emptyLabel}</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.label}
          </option>
        ))}
      </select>
      {help ? <p className="text-xs text-muted-foreground">{help}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Roles and stage
// ---------------------------------------------------------------------------

/**
 * Appoint the people who run the case. The database refuses an investigator
 * who is also the chair, and refuses either role to the employee facing the
 * case, so those refusals are the authority here rather than this form.
 */
export function AssignRolesDialog({
  caseId,
  people,
  investigatorId,
  chairId,
  hrAdviserId,
}: {
  caseId: string;
  people: PersonOption[];
  investigatorId: string | null;
  chairId: string | null;
  hrAdviserId: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await assignCaseRolesAction(prev, formData);
    if (result.ok) {
      toast.success("Roles updated.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Assign roles
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Who is running this case</DialogTitle>
          <DialogDescription>
            The investigator establishes the facts. The chair hears the case and
            decides it. They cannot be the same person, and neither can be the
            employee the case concerns.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />
          <PersonSelect
            id={`roles-investigator-${caseId}`}
            name="investigator_employee_id"
            label="Investigator"
            people={people}
            defaultValue={investigatorId}
            emptyLabel="No investigator appointed"
          />
          <PersonSelect
            id={`roles-chair-${caseId}`}
            name="chair_employee_id"
            label="Chair"
            people={people}
            defaultValue={chairId}
            emptyLabel="No chair appointed"
            help="The chair cannot be the investigator, and cannot decide a case they investigated."
          />
          <PersonSelect
            id={`roles-hr-${caseId}`}
            name="hr_adviser_employee_id"
            label="HR adviser"
            people={people}
            defaultValue={hrAdviserId}
            emptyLabel="No HR adviser appointed"
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save roles"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Set the stage by hand, including closing or withdrawing the case. */
export function SetCaseStageDialog({
  caseId,
  status,
}: {
  caseId: string;
  status: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState(status);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await setCaseStageAction(prev, formData);
    if (result.ok) {
      toast.success("Case stage updated.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const needsNote = nextStatus === "closed" || nextStatus === "withdrawn";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Set stage
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Set the case stage</DialogTitle>
          <DialogDescription>
            The stage is a label. What the case actually is remains the
            allegations, the investigation, the hearings and the sanctions
            recorded on it — none of which this changes.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          <div className="grid gap-2">
            <Label htmlFor={`stage-${caseId}`}>Stage</Label>
            <select
              id={`stage-${caseId}`}
              name="status"
              value={nextStatus}
              onChange={(event) => setNextStatus(event.target.value)}
              className={SELECT_CLASS}
            >
              {CASE_STAGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`stage-note-${caseId}`}>
              {nextStatus === "withdrawn"
                ? "Why the case is being withdrawn"
                : "What the case came to"}
              {needsNote ? "" : " (optional)"}
            </Label>
            <Textarea
              id={`stage-note-${caseId}`}
              name="note"
              rows={3}
              maxLength={4000}
            />
            {needsNote ? (
              <p className="text-xs text-muted-foreground">
                Required, at least 10 characters.
              </p>
            ) : null}
            <FieldErrors errors={failure?.fieldErrors?.note} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Set stage"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Allegations
// ---------------------------------------------------------------------------

export function AddAllegationDialog({
  caseId,
  policyVersions,
}: {
  caseId: string;
  policyVersions: PolicyVersionOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ allegationId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addAllegationAction(prev, formData);
    if (result.ok) {
      toast.success("Allegation added. It still has to be put to the employee.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Add allegation
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add an allegation</DialogTitle>
          <DialogDescription>
            Write it as the employee will read it. A hearing cannot be marked
            held while any allegation on this case has not been put to them.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          <div className="grid gap-2">
            <Label htmlFor={`allegation-${caseId}`}>The allegation</Label>
            <Textarea
              id={`allegation-${caseId}`}
              name="allegation"
              rows={3}
              required
              minLength={10}
              maxLength={4000}
              placeholder="What the employee is said to have done, when, and where."
            />
            <FieldErrors errors={field("allegation")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`allegation-detail-${caseId}`}>
              Detail (optional)
            </Label>
            <Textarea
              id={`allegation-detail-${caseId}`}
              name="detail"
              rows={3}
              maxLength={8000}
              placeholder="What this rests on."
            />
            <FieldErrors errors={field("detail")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`allegation-policy-${caseId}`}>
                Policy relied on (optional)
              </Label>
              <select
                id={`allegation-policy-${caseId}`}
                name="policy_version_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">No policy cited</option>
                {policyVersions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                The exact version, so it stays tied to the wording in force at
                the time.
              </p>
              <FieldErrors errors={field("policy_version_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`allegation-clause-${caseId}`}>
                Clause (optional)
              </Label>
              <Input
                id={`allegation-clause-${caseId}`}
                name="policy_clause"
                maxLength={120}
                placeholder="e.g. 4.2"
              />
              <FieldErrors errors={field("policy_clause")} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add allegation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record that the allegation was put to the employee, and how. */
export function RecordNotifiedDialog({
  allegationId,
  alreadyNotified,
}: {
  allegationId: string;
  alreadyNotified: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordAllegationNotifiedAction(prev, formData);
    if (result.ok) {
      toast.success("Recorded.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={alreadyNotified ? "outline" : "default"} size="xs">
          {alreadyNotified ? "Amend notice" : "Record notice"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>When was this put to the employee?</DialogTitle>
          <DialogDescription>
            Until this is recorded, no hearing on this case can be marked held.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="allegation_id" value={allegationId} />

          <DateTimeField
            id={`notified-at-${allegationId}`}
            name="notified_at"
            label="Date and time"
            defaultLocal={nowLocalIso()}
            required
          />

          <div className="grid gap-2">
            <Label htmlFor={`notified-method-${allegationId}`}>How</Label>
            <select
              id={`notified-method-${allegationId}`}
              name="notified_method"
              defaultValue="letter"
              className={SELECT_CLASS}
            >
              {NOTIFICATION_METHOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.notified_method} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record the employee's answer, in their words. */
export function RecordResponseDialog({
  allegationId,
  existingResponse,
}: {
  allegationId: string;
  existingResponse: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordAllegationResponseAction(prev, formData);
    if (result.ok) {
      toast.success("Response recorded.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          {existingResponse ? "Amend response" : "Record response"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>What the employee said</DialogTitle>
          <DialogDescription>
            Record it as they put it. Once a finding has been made against this
            allegation, the database freezes both the wording of the allegation
            and this response.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="allegation_id" value={allegationId} />

          <div className="grid gap-2">
            <Label htmlFor={`response-${allegationId}`}>Their response</Label>
            <Textarea
              id={`response-${allegationId}`}
              name="employee_response"
              rows={4}
              required
              maxLength={8000}
              defaultValue={existingResponse ?? ""}
            />
            <FieldErrors errors={failure?.fieldErrors?.employee_response} />
          </div>

          <DateTimeField
            id={`responded-at-${allegationId}`}
            name="responded_at"
            label="When they answered"
            defaultLocal={nowLocalIso()}
            required
          />

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record response"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record the finding on an allegation, with the reasoning behind it. */
export function RecordFindingDialog({
  allegationId,
  notified,
}: {
  allegationId: string;
  notified: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordAllegationFindingAction(prev, formData);
    if (result.ok) {
      toast.success("Finding recorded.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Record finding
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Finding on this allegation</DialogTitle>
          <DialogDescription>
            Recording a finding fixes the allegation and the employee&rsquo;s
            response as they stand — neither can be changed afterwards.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="allegation_id" value={allegationId} />

          {!notified ? (
            <p
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              This allegation has not been recorded as put to the employee.
            </p>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`finding-${allegationId}`}>Finding</Label>
            <select
              id={`finding-${allegationId}`}
              name="finding"
              defaultValue=""
              required
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Select a finding…
              </option>
              {FINDING_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.finding} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`finding-reason-${allegationId}`}>Reasoning</Label>
            <Textarea
              id={`finding-reason-${allegationId}`}
              name="finding_reason"
              rows={4}
              required
              minLength={10}
              maxLength={8000}
              placeholder="What led to this finding, and what was taken into account."
            />
            <FieldErrors errors={failure?.fieldErrors?.finding_reason} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record finding"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Investigation
// ---------------------------------------------------------------------------

export function StartInvestigationDialog({
  caseId,
  people,
  defaultInvestigatorId,
}: {
  caseId: string;
  people: PersonOption[];
  defaultInvestigatorId: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ investigationId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await startInvestigationAction(prev, formData);
    if (result.ok) {
      toast.success("Investigation opened.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Open investigation
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Open an investigation</DialogTitle>
          <DialogDescription>
            The investigator establishes the facts and recommends what should
            happen next. They do not decide the outcome — the database will not
            let the person who investigated be recorded as the decision-maker.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          <PersonSelect
            id={`inv-investigator-${caseId}`}
            name="investigator_employee_id"
            label="Investigator"
            people={people}
            defaultValue={defaultInvestigatorId}
            emptyLabel="Use the investigator named on the case"
          />

          <div className="grid gap-2">
            <Label htmlFor={`inv-started-${caseId}`}>Started on</Label>
            <Input
              id={`inv-started-${caseId}`}
              name="started_on"
              type="date"
              required
              defaultValue={todayIso()}
            />
            <FieldErrors errors={failure?.fieldErrors?.started_on} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`inv-terms-${caseId}`}>
              Terms of reference (optional)
            </Label>
            <Textarea
              id={`inv-terms-${caseId}`}
              name="terms_of_reference"
              rows={3}
              maxLength={8000}
              placeholder="What the investigation is to establish."
            />
            <FieldErrors errors={failure?.fieldErrors?.terms_of_reference} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Open investigation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CompleteInvestigationDialog({
  investigationId,
}: {
  investigationId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await completeInvestigationAction(prev, formData);
    if (result.ok) {
      toast.success("Investigation completed.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Complete investigation
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Complete the investigation</DialogTitle>
          <DialogDescription>
            The recommendation is a recommendation. Whoever chairs the hearing
            decides the outcome.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="investigation_id" value={investigationId} />

          <div className="grid gap-2">
            <Label htmlFor={`inv-completed-${investigationId}`}>
              Completed on
            </Label>
            <Input
              id={`inv-completed-${investigationId}`}
              name="completed_on"
              type="date"
              required
              defaultValue={todayIso()}
            />
            <FieldErrors errors={failure?.fieldErrors?.completed_on} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`inv-findings-${investigationId}`}>Findings</Label>
            <Textarea
              id={`inv-findings-${investigationId}`}
              name="findings"
              rows={5}
              required
              minLength={10}
              maxLength={20_000}
            />
            <FieldErrors errors={failure?.fieldErrors?.findings} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`inv-recommendation-${investigationId}`}>
              Recommendation
            </Label>
            <select
              id={`inv-recommendation-${investigationId}`}
              name="recommendation"
              defaultValue=""
              required
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Select…
              </option>
              {RECOMMENDATION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.recommendation} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Complete investigation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add an item of evidence. Evidence cannot be edited or removed afterwards. */
export function AddEvidenceDialog({
  investigationId,
  people,
}: {
  investigationId: string;
  people: PersonOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confidential, setConfidential] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await addInvestigationEvidenceAction(prev, formData);
    if (result.ok) {
      toast.success("Evidence recorded.");
      setOpen(false);
      setConfidential(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          Add evidence
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add evidence</DialogTitle>
          <DialogDescription>
            An item of evidence cannot be edited or deleted once recorded.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="investigation_id" value={investigationId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`ev-type-${investigationId}`}>Kind</Label>
              <select
                id={`ev-type-${investigationId}`}
                name="evidence_type"
                defaultValue="statement"
                className={SELECT_CLASS}
              >
                {EVIDENCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("evidence_type")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`ev-collected-${investigationId}`}>
                Collected on
              </Label>
              <Input
                id={`ev-collected-${investigationId}`}
                name="collected_on"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("collected_on")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`ev-title-${investigationId}`}>Title</Label>
            <Input
              id={`ev-title-${investigationId}`}
              name="title"
              required
              minLength={3}
              maxLength={200}
            />
            <FieldErrors errors={field("title")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`ev-detail-${investigationId}`}>
              Detail (optional)
            </Label>
            <Textarea
              id={`ev-detail-${investigationId}`}
              name="detail"
              rows={4}
              maxLength={20_000}
            />
            <FieldErrors errors={field("detail")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <PersonSelect
              id={`ev-witness-${investigationId}`}
              name="witness_employee_id"
              label="Witness (colleague, optional)"
              people={people}
              emptyLabel="Not a colleague"
            />
            <div className="grid gap-2">
              <Label htmlFor={`ev-witness-name-${investigationId}`}>
                Witness name (optional)
              </Label>
              <Input
                id={`ev-witness-name-${investigationId}`}
                name="witness_name"
                maxLength={150}
                placeholder="For someone outside the business"
              />
              <FieldErrors errors={field("witness_name")} />
            </div>
          </div>

          <div className="grid gap-2 rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id={`ev-confidential-${investigationId}`}
                name="is_confidential"
                checked={confidential}
                onCheckedChange={(value) => setConfidential(value === true)}
              />
              <Label
                htmlFor={`ev-confidential-${investigationId}`}
                className="font-normal"
              >
                Withhold this item from the employee
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">
              Withheld items are not shown to the employee anywhere in the
              system. Withholding evidence limits their ability to answer it, so
              it needs a reason.
            </p>
            {confidential ? (
              <div className="grid gap-2">
                <Label htmlFor={`ev-conf-reason-${investigationId}`}>
                  Why it is withheld
                </Label>
                <Textarea
                  id={`ev-conf-reason-${investigationId}`}
                  name="confidentiality_reason"
                  rows={2}
                  maxLength={1000}
                />
                <FieldErrors errors={field("confidentiality_reason")} />
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add evidence"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Hearings
// ---------------------------------------------------------------------------

export function ScheduleHearingDialog({
  caseId,
  people,
  defaultChairId,
  unnotifiedAllegations,
}: {
  caseId: string;
  people: PersonOption[];
  defaultChairId: string | null;
  unnotifiedAllegations: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ hearingId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await scheduleHearingAction(prev, formData);
    if (result.ok) {
      toast.success("Hearing scheduled.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Schedule hearing
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule a hearing</DialogTitle>
          <DialogDescription>
            Scheduling records the arrangements. Notice to the employee is
            recorded separately, and the hearing cannot be marked held without
            it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          {unnotifiedAllegations > 0 ? (
            <p
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              {plural(unnotifiedAllegations, "allegation")} on this case have not
              been put to the employee. The hearing can be scheduled, but the
              database will refuse to mark it held until they have been.
            </p>
          ) : null}

          <DateTimeField
            id={`hearing-when-${caseId}`}
            name="scheduled_for"
            label="Date and time"
            required
          />

          <div className="grid gap-2">
            <Label htmlFor={`hearing-location-${caseId}`}>
              Location (optional)
            </Label>
            <Input
              id={`hearing-location-${caseId}`}
              name="location"
              maxLength={200}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <PersonSelect
              id={`hearing-chair-${caseId}`}
              name="chair_employee_id"
              label="Chair"
              people={people}
              defaultValue={defaultChairId}
              emptyLabel="Use the chair named on the case"
            />
            <PersonSelect
              id={`hearing-hr-${caseId}`}
              name="hr_present_employee_id"
              label="HR present (optional)"
              people={people}
              emptyLabel="Nobody from HR"
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id={`hearing-companion-${caseId}`}
              name="companion_offered"
              defaultChecked
            />
            <Label
              htmlFor={`hearing-companion-${caseId}`}
              className="font-normal"
            >
              The employee has been offered the right to be accompanied
            </Label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Schedule hearing"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RecordNoticeDialog({
  hearingId,
  alreadyNotified,
  companionOffered,
  companionName,
}: {
  hearingId: string;
  alreadyNotified: boolean;
  companionOffered: boolean;
  companionName: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordHearingNoticeAction(prev, formData);
    if (result.ok) {
      toast.success("Notice recorded.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={alreadyNotified ? "outline" : "default"} size="xs">
          {alreadyNotified ? "Amend notice" : "Record notice"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Notice of the hearing</DialogTitle>
          <DialogDescription>
            When the employee was given notice. The database requires this
            before the hearing can be marked held.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="hearing_id" value={hearingId} />

          <DateTimeField
            id={`notice-at-${hearingId}`}
            name="employee_notified_at"
            label="Notice given"
            defaultLocal={nowLocalIso()}
            required
          />

          <div className="flex items-center gap-2">
            <Checkbox
              id={`notice-companion-${hearingId}`}
              name="companion_offered"
              defaultChecked={companionOffered}
            />
            <Label
              htmlFor={`notice-companion-${hearingId}`}
              className="font-normal"
            >
              The right to be accompanied was offered
            </Label>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`notice-companion-name-${hearingId}`}>
              Companion (optional)
            </Label>
            <Input
              id={`notice-companion-name-${hearingId}`}
              name="companion_name"
              maxLength={150}
              defaultValue={companionName ?? ""}
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record notice"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Close a hearing off as held, or adjourn it.
 *
 * The fairness checks are the database's: every allegation put to the
 * employee, a recorded notice date, and — when they did not attend — either an
 * adjournment or a written justification for going ahead. This form makes the
 * choice explicit rather than defaulting to one.
 */
export function RecordHearingOutcomeDialog({
  hearingId,
  hearingNumber,
  hasNotice,
  unnotifiedAllegations,
}: {
  hearingId: string;
  hearingNumber: number;
  hasNotice: boolean;
  unnotifiedAllegations: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<"held" | "adjourned">("held");
  const [attended, setAttended] = useState("true");
  const [inAbsence, setInAbsence] = useState(false);
  const [justification, setJustification] = useState("");

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await recordHearingOutcomeAction(prev, formData);
    if (result.ok) {
      toast.success(
        outcome === "held" ? "Hearing recorded as held." : "Hearing adjourned.",
      );
      setOpen(false);
      router.refresh();
    } else {
      // Verbatim: the database refuses, for example, a hearing held on an
      // allegation the employee has not seen.
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const didNotAttend = attended === "false";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs">Record outcome</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Hearing {hearingNumber}</DialogTitle>
          <DialogDescription>
            Once a hearing is recorded as held, its minutes and its record
            cannot be rewritten.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="hearing_id" value={hearingId} />

          {unnotifiedAllegations > 0 || !hasNotice ? (
            <div
              role="alert"
              className="grid gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              {unnotifiedAllegations > 0 ? (
                <p>
                  {plural(unnotifiedAllegations, "allegation")} have not been put
                  to the employee. A hearing cannot be held on an allegation they
                  have not seen.
                </p>
              ) : null}
              {!hasNotice ? (
                <p>
                  No notice date has been recorded for this hearing. Record it
                  before marking the hearing held.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`outcome-${hearingId}`}>Outcome</Label>
            <select
              id={`outcome-${hearingId}`}
              name="outcome"
              value={outcome}
              onChange={(event) =>
                setOutcome(event.target.value as "held" | "adjourned")
              }
              className={SELECT_CLASS}
            >
              <option value="held">The hearing was held</option>
              <option value="adjourned">The hearing was adjourned</option>
            </select>
          </div>

          {outcome === "adjourned" ? (
            <div className="grid gap-2">
              <Label htmlFor={`adjourned-reason-${hearingId}`}>
                Why it was adjourned
              </Label>
              <Textarea
                id={`adjourned-reason-${hearingId}`}
                name="adjourned_reason"
                rows={3}
                maxLength={2000}
                required
              />
              <FieldErrors errors={failure?.fieldErrors?.adjourned_reason} />
            </div>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`attended-${hearingId}`}>
              Did the employee attend?
            </Label>
            <select
              id={`attended-${hearingId}`}
              name="employee_attended"
              value={attended}
              onChange={(event) => setAttended(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="true">Yes, they attended</option>
              <option value="false">No, they did not attend</option>
            </select>
          </div>

          {didNotAttend ? (
            <div className="grid gap-3 rounded-md border p-3">
              <div className="grid gap-2">
                <Label htmlFor={`non-attendance-${hearingId}`}>
                  Reason given for not attending (optional)
                </Label>
                <Input
                  id={`non-attendance-${hearingId}`}
                  name="non_attendance_reason"
                  maxLength={2000}
                />
              </div>

              {outcome === "held" ? (
                <>
                  <p className="text-sm">
                    The employee did not attend. A hearing can only be recorded
                    as held in their absence if going ahead is justified in
                    writing. Otherwise, adjourn it.
                  </p>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`in-absence-${hearingId}`}
                      name="proceeded_in_absence"
                      checked={inAbsence}
                      onCheckedChange={(value) => setInAbsence(value === true)}
                    />
                    <Label
                      htmlFor={`in-absence-${hearingId}`}
                      className="font-normal"
                    >
                      The hearing went ahead in their absence
                    </Label>
                  </div>
                  {inAbsence ? (
                    <div className="grid gap-2">
                      <Label htmlFor={`justification-${hearingId}`}>
                        Justification for proceeding
                      </Label>
                      <Textarea
                        id={`justification-${hearingId}`}
                        name="absence_justification"
                        rows={3}
                        maxLength={4000}
                        value={justification}
                        onChange={(event) => setJustification(event.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        {justification.trim().length}/{ABSENCE_JUSTIFICATION_MIN}{" "}
                        characters — the database requires at least{" "}
                        {ABSENCE_JUSTIFICATION_MIN}.
                      </p>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          {outcome === "held" ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`companion-${hearingId}`}>
                  Who accompanied the employee (optional)
                </Label>
                <Input
                  id={`companion-${hearingId}`}
                  name="companion_name"
                  maxLength={150}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor={`minutes-${hearingId}`}>Minutes</Label>
                <Textarea
                  id={`minutes-${hearingId}`}
                  name="minutes"
                  rows={8}
                  maxLength={50_000}
                  placeholder="What was put, what was answered, and what was decided."
                />
                <p className="text-xs text-muted-foreground">
                  These become fixed once the hearing is recorded as held.
                </p>
                <FieldErrors errors={failure?.fieldErrors?.minutes} />
              </div>
            </>
          ) : null}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending
                ? "Saving…"
                : outcome === "held"
                  ? "Record as held"
                  : "Record adjournment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Sanctions
// ---------------------------------------------------------------------------

export function ImposeSanctionDialog({
  caseId,
  sanctionTypes,
  hearings,
  people,
  defaultDecidedById,
  heldHearings,
}: {
  caseId: string;
  sanctionTypes: SanctionTypeOption[];
  hearings: HearingOption[];
  people: PersonOption[];
  defaultDecidedById: string | null;
  heldHearings: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typeId, setTypeId] = useState("");

  const [state, formAction, pending] = useActionState<
    ActionResult<{ sanctionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await imposeSanctionAction(prev, formData);
    if (result.ok) {
      toast.success("Sanction recorded.");
      setOpen(false);
      router.refresh();
    } else {
      // Verbatim: the database refuses a sanction that requires a hearing
      // where none has been held, and one decided by the investigator.
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const selected = sanctionTypes.find((type) => type.id === typeId) ?? null;
  const blocked = selected?.requiresHearing === true && heldHearings === 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Impose sanction
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Impose a sanction</DialogTitle>
          <DialogDescription>
            A sanction is a decision about someone&rsquo;s employment. It is
            recorded against the case, expires when its validity period runs
            out, and can be appealed.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          <div className="grid gap-2">
            <Label htmlFor={`sanction-type-${caseId}`}>Sanction</Label>
            <select
              id={`sanction-type-${caseId}`}
              name="sanction_type_id"
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
              required
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Select a sanction…
              </option>
              {sanctionTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={field("sanction_type_id")} />
          </div>

          {selected ? (
            <div className="grid gap-1 rounded-md border p-3 text-sm">
              <p>
                {selected.requiresHearing
                  ? "This sanction requires a hearing the employee had the chance to answer."
                  : "This sanction does not require a hearing."}
              </p>
              <p className="text-muted-foreground">
                {selected.defaultValidityMonths === null
                  ? "It has no default expiry. Leave the expiry date blank only if it is meant to stand indefinitely."
                  : `Unless an expiry date is given, it will run for ${plural(
                      selected.defaultValidityMonths,
                      "month",
                    )} and then stop counting towards escalation.`}
              </p>
              {selected.endsEmployment ? (
                <p className="font-medium text-destructive">
                  This sanction ends the employment relationship.
                </p>
              ) : null}
            </div>
          ) : null}

          {blocked ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              No hearing on this case has been recorded as held. The database
              will refuse this sanction until one has been.
            </p>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor={`sanction-hearing-${caseId}`}>
              Hearing it follows (optional)
            </Label>
            <select
              id={`sanction-hearing-${caseId}`}
              name="hearing_id"
              defaultValue={hearings[0]?.id ?? ""}
              className={SELECT_CLASS}
            >
              <option value="">Not linked to a hearing</option>
              {hearings.map((hearing) => (
                <option key={hearing.id} value={hearing.id}>
                  {hearing.label}
                </option>
              ))}
            </select>
          </div>

          <PersonSelect
            id={`sanction-decided-${caseId}`}
            name="decided_by_employee_id"
            label="Decision taken by"
            people={people}
            defaultValue={defaultDecidedById}
            emptyLabel="Use the chair named on the case"
            help="The person who investigated the case cannot be recorded here — the database refuses it."
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor={`sanction-issued-${caseId}`}>Issued on</Label>
              <Input
                id={`sanction-issued-${caseId}`}
                name="issued_on"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("issued_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`sanction-effective-${caseId}`}>
                Effective from
              </Label>
              <Input
                id={`sanction-effective-${caseId}`}
                name="effective_from"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("effective_from")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`sanction-expires-${caseId}`}>
                Expires (optional)
              </Label>
              <Input
                id={`sanction-expires-${caseId}`}
                name="expires_on"
                type="date"
              />
              <FieldErrors errors={field("expires_on")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`sanction-reason-${caseId}`}>Reason</Label>
            <Textarea
              id={`sanction-reason-${caseId}`}
              name="reason"
              rows={4}
              required
              minLength={10}
              maxLength={8000}
              placeholder="What was found, and why this sanction follows from it."
            />
            <FieldErrors errors={field("reason")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Impose sanction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Appeals
// ---------------------------------------------------------------------------

export function LodgeAppealDialog({
  caseId,
  sanctions,
  people,
}: {
  caseId: string;
  sanctions: SanctionOption[];
  people: PersonOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ appealId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await lodgeAppealAction(prev, formData);
    if (result.ok) {
      toast.success("Appeal lodged.");
      setOpen(false);
      router.refresh();
    } else {
      // Verbatim: the database refuses a chair who made the decision being
      // appealed, or who is the employee themselves.
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Lodge appeal
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Lodge an appeal</DialogTitle>
          <DialogDescription>
            Recorded on the employee&rsquo;s behalf, in the terms they put it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="case_id" value={caseId} />

          <div className="grid gap-2">
            <Label htmlFor={`appeal-sanction-${caseId}`}>
              Sanction being appealed (optional)
            </Label>
            <select
              id={`appeal-sanction-${caseId}`}
              name="sanction_id"
              defaultValue={sanctions[0]?.id ?? ""}
              className={SELECT_CLASS}
            >
              <option value="">Against the case as a whole</option>
              {sanctions.map((sanction) => (
                <option key={sanction.id} value={sanction.id}>
                  {sanction.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`appeal-lodged-${caseId}`}>Lodged on</Label>
            <Input
              id={`appeal-lodged-${caseId}`}
              name="lodged_on"
              type="date"
              required
              defaultValue={todayIso()}
            />
            <FieldErrors errors={field("lodged_on")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`appeal-grounds-${caseId}`}>Grounds</Label>
            <Textarea
              id={`appeal-grounds-${caseId}`}
              name="grounds"
              rows={4}
              required
              minLength={10}
              maxLength={8000}
            />
            <FieldErrors errors={field("grounds")} />
          </div>

          <PersonSelect
            id={`appeal-chair-${caseId}`}
            name="chair_employee_id"
            label="Appeal chair (optional)"
            people={people}
            emptyLabel="Not yet appointed"
            help="An appeal cannot be heard by the person whose decision is being appealed, or by the employee themselves."
          />

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Lodge appeal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Decide an appeal. Upholding it sets the sanction aside.
 *
 * The database refuses whoever made the decision under appeal, whatever
 * permissions they hold, so that refusal is stated up front rather than
 * discovered on submit.
 */
export function DecideAppealDialog({
  appealId,
  sanctionLabel,
}: {
  appealId: string;
  sanctionLabel: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] =
    useState<(typeof APPEAL_OUTCOME_OPTIONS)[number]["value"]>("dismissed");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  const selected = APPEAL_OUTCOME_OPTIONS.find(
    (option) => option.value === outcome,
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs">Decide appeal</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Decide this appeal</DialogTitle>
          <DialogDescription>
            {sanctionLabel
              ? `Brought against ${sanctionLabel}.`
              : "Brought against the case as a whole."}{" "}
            The reasoning is recorded with the decision and cannot be left out.
            If you made the decision under appeal, the database will refuse to
            let you decide the appeal against it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`appeal-outcome-${appealId}`}>Outcome</Label>
            <select
              id={`appeal-outcome-${appealId}`}
              value={outcome}
              onChange={(event) =>
                setOutcome(
                  event.target.value as (typeof APPEAL_OUTCOME_OPTIONS)[number]["value"],
                )
              }
              className={SELECT_CLASS}
            >
              {APPEAL_OUTCOME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {selected ? (
              <p className="text-xs text-muted-foreground">
                {selected.description}
              </p>
            ) : null}
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`appeal-reason-${appealId}`}>Reasoning</Label>
            <Textarea
              id={`appeal-reason-${appealId}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={4}
              maxLength={8000}
            />
            <p className="text-xs text-muted-foreground">
              {reason.trim().length}/{APPEAL_REASON_MIN} characters — the
              database requires at least {APPEAL_REASON_MIN}.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              const trimmed = reason.trim();
              if (trimmed.length < APPEAL_REASON_MIN) {
                toast.error(
                  `An appeal decision must record its reasoning — at least ${APPEAL_REASON_MIN} characters.`,
                );
                return;
              }
              startTransition(async () => {
                const result = await decideAppealAction(appealId, outcome, trimmed);
                if (result.ok) {
                  toast.success("Appeal decided.");
                  setOpen(false);
                  setReason("");
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Saving…" : "Record decision"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
