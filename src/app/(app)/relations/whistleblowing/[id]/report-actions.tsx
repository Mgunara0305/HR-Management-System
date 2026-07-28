"use client";

import { useActionState, useState } from "react";
import { MessageSquare, Search, ShieldAlert, Stamp } from "lucide-react";
import { toast } from "sonner";

import {
  addReportMessageAction,
  assignInvestigatorAction,
  recordReportOutcomeAction,
  recordRetaliationCheckAction,
  triageReportAction,
} from "@/domains/whistleblowing/actions";
import {
  OUTCOME_STATUS_OPTIONS,
  REASON_MIN,
  TRIAGE_STATUS_OPTIONS,
  todayIso,
} from "@/domains/whistleblowing/format";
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

export interface InvestigatorOption {
  id: string;
  name: string;
  employeeNumber: string | null;
}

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

/** Decide what happens to a report and record why. */
export function TriageReportDialog({
  reportId,
  currentStatus,
  currentTriageNote,
  currentRetaliationDue,
}: {
  reportId: string;
  currentStatus: string;
  currentTriageNote: string | null;
  currentRetaliationDue: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(
    TRIAGE_STATUS_OPTIONS.some((option) => option.value === currentStatus)
      ? currentStatus
      : "triaged",
  );
  const [state, formAction, pending] = useDialogForm(
    triageReportAction,
    "Triage recorded.",
    () => setOpen(false),
  );

  const selected = TRIAGE_STATUS_OPTIONS.find((option) => option.value === status);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Stamp className="size-4" aria-hidden />
          {currentTriageNote ? "Revise triage" : "Triage"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Triage this report</DialogTitle>
          <DialogDescription>
            Decide what happens to the concern and record the reason. The
            retaliation check date is the point at which someone will look at
            whether the reporter has suffered for speaking up.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="report_id" value={reportId} />

          <div className="grid gap-2">
            <Label htmlFor="triage-status">Decision</Label>
            <select
              id="triage-status"
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={SELECT_CLASS}
            >
              {TRIAGE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {selected ? (
              <p className="text-xs text-muted-foreground">{selected.description}</p>
            ) : null}
            <FieldErrors errors={fieldErrors(state, "status")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="triage-note">
              Reason{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="triage-note"
              name="triage_note"
              rows={4}
              required
              minLength={REASON_MIN}
              maxLength={4000}
              defaultValue={currentTriageNote ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "triage_note")} />
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="triage-retaliation">
              Retaliation check due (optional)
            </Label>
            <Input
              id="triage-retaliation"
              name="retaliation_check_due"
              type="date"
              defaultValue={currentRetaliationDue ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "retaliation_check_due")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record triage"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Appoint an investigator, internal or external, and set the terms. */
export function AssignInvestigatorDialog({
  reportId,
  employees,
  hasInvestigation,
  currentInvestigatorId,
  currentIsExternal,
  currentFirm,
  currentTerms,
  currentStartedOn,
}: {
  reportId: string;
  employees: InvestigatorOption[];
  hasInvestigation: boolean;
  currentInvestigatorId: string | null;
  currentIsExternal: boolean;
  currentFirm: string | null;
  currentTerms: string | null;
  currentStartedOn: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [isExternal, setIsExternal] = useState(currentIsExternal);
  const [state, formAction, pending] = useDialogForm(
    assignInvestigatorAction,
    "Investigator appointed.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Search className="size-4" aria-hidden />
          {hasInvestigation ? "Change investigator" : "Appoint investigator"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Appoint an investigator</DialogTitle>
          <DialogDescription>
            An investigator should have no stake in what has been reported. Use
            an external firm where the concern reaches into the people who would
            otherwise investigate it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="report_id" value={reportId} />

          <div className="flex items-center gap-2">
            <input
              id="investigation-external"
              name="is_external"
              type="checkbox"
              checked={isExternal}
              onChange={(event) => setIsExternal(event.target.checked)}
              className="size-4 rounded border-input"
            />
            <Label htmlFor="investigation-external" className="font-normal">
              Carried out by an external firm
            </Label>
          </div>

          {isExternal ? (
            <div className="grid gap-2">
              <Label htmlFor="investigation-firm">External firm</Label>
              <Input
                id="investigation-firm"
                name="external_firm"
                maxLength={200}
                defaultValue={currentFirm ?? ""}
              />
              <FieldErrors errors={fieldErrors(state, "external_firm")} />
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="investigation-investigator">Investigator</Label>
              <select
                id="investigation-investigator"
                name="investigator_employee_id"
                defaultValue={currentInvestigatorId ?? ""}
                className={SELECT_CLASS}
              >
                <option value="">Choose an employee…</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                    {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                  </option>
                ))}
              </select>
              {employees.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No employee record is visible to you here. Record the work as
                  external instead.
                </p>
              ) : null}
              <FieldErrors errors={fieldErrors(state, "investigator_employee_id")} />
            </div>
          )}

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="investigation-started">Started on</Label>
            <Input
              id="investigation-started"
              name="started_on"
              type="date"
              required
              defaultValue={currentStartedOn ?? todayIso()}
            />
            <FieldErrors errors={fieldErrors(state, "started_on")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="investigation-terms">
              Terms of reference (optional)
            </Label>
            <Textarea
              id="investigation-terms"
              name="terms_of_reference"
              rows={4}
              maxLength={4000}
              defaultValue={currentTerms ?? ""}
              placeholder="What the investigation will and will not cover"
            />
            <FieldErrors errors={fieldErrors(state, "terms_of_reference")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Appoint"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Add an internal note, or a reply the reporter can read. The two are separate
 * controls on purpose: it should never be a surprise which one is which.
 */
export function AddMessageDialog({
  reportId,
  direction,
  isAnonymous,
}: {
  reportId: string;
  direction: "internal" | "to_reporter";
  isAnonymous: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    addReportMessageAction,
    direction === "internal" ? "Internal note added." : "Reply recorded.",
    () => setOpen(false),
  );

  const internal = direction === "internal";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <MessageSquare className="size-4" aria-hidden />
          {internal ? "Add internal note" : "Reply to reporter"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {internal ? "Add an internal note" : "Reply to the reporter"}
          </DialogTitle>
          <DialogDescription>
            {internal
              ? "Only people who can handle whistleblowing reports see internal notes. They are never returned to the reporter."
              : isAnonymous
                ? "The reporter reads this only when they come back with their reference and access code. There is no way to notify them, so keep the reply self-contained."
                : "The reporter can read this reply."}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="report_id" value={reportId} />
          <input type="hidden" name="direction" value={direction} />
          <div className="grid gap-2">
            <Label htmlFor={`message-${direction}`}>
              {internal ? "Note" : "Reply"}
            </Label>
            <Textarea
              id={`message-${direction}`}
              name="body"
              rows={6}
              required
              minLength={2}
              maxLength={8000}
            />
            <FieldErrors errors={fieldErrors(state, "body")} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : internal ? "Add note" : "Send reply"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record the findings of the investigation and the outcome of the report. */
export function RecordOutcomeDialog({
  reportId,
  hasInvestigation,
  currentStatus,
  currentOutcome,
  currentOutcomeSummary,
  currentFindings,
  currentRecommendation,
  currentCompletedOn,
}: {
  reportId: string;
  hasInvestigation: boolean;
  currentStatus: string;
  currentOutcome: string | null;
  currentOutcomeSummary: string | null;
  currentFindings: string | null;
  currentRecommendation: string | null;
  currentCompletedOn: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(
    OUTCOME_STATUS_OPTIONS.some((option) => option.value === currentStatus)
      ? currentStatus
      : "substantiated",
  );
  const [state, formAction, pending] = useDialogForm(
    recordReportOutcomeAction,
    "Outcome recorded.",
    () => setOpen(false),
  );

  const selected = OUTCOME_STATUS_OPTIONS.find((option) => option.value === status);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>{currentOutcome ? "Revise outcome" : "Record outcome"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record the outcome</DialogTitle>
          <DialogDescription>
            The summary is written for the reporter: it is the part they can be
            told when they come back for it.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="report_id" value={reportId} />

          <div className="grid gap-2">
            <Label htmlFor="outcome-status">Finding</Label>
            <select
              id="outcome-status"
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={SELECT_CLASS}
            >
              {OUTCOME_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {selected ? (
              <p className="text-xs text-muted-foreground">{selected.description}</p>
            ) : null}
            <FieldErrors errors={fieldErrors(state, "status")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="outcome-short">Outcome</Label>
            <Input
              id="outcome-short"
              name="outcome"
              required
              minLength={3}
              maxLength={300}
              defaultValue={currentOutcome ?? ""}
              placeholder="Stock controls tightened and a supplier contract ended"
            />
            <FieldErrors errors={fieldErrors(state, "outcome")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="outcome-summary">
              Summary for the reporter{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="outcome-summary"
              name="outcome_summary"
              rows={5}
              required
              minLength={REASON_MIN}
              maxLength={8000}
              defaultValue={currentOutcomeSummary ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "outcome_summary")} />
          </div>

          {hasInvestigation ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="outcome-findings">Investigation findings</Label>
                <Textarea
                  id="outcome-findings"
                  name="findings"
                  rows={5}
                  maxLength={8000}
                  defaultValue={currentFindings ?? ""}
                />
                <FieldErrors errors={fieldErrors(state, "findings")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="outcome-recommendation">Recommendation</Label>
                <Textarea
                  id="outcome-recommendation"
                  name="recommendation"
                  rows={3}
                  maxLength={4000}
                  defaultValue={currentRecommendation ?? ""}
                />
                <FieldErrors errors={fieldErrors(state, "recommendation")} />
              </div>
              <div className="grid gap-2 sm:max-w-xs">
                <Label htmlFor="outcome-completed">Investigation completed on</Label>
                <Input
                  id="outcome-completed"
                  name="completed_on"
                  type="date"
                  defaultValue={currentCompletedOn ?? ""}
                />
                <FieldErrors errors={fieldErrors(state, "completed_on")} />
              </div>
            </>
          ) : (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              No investigation has been opened, so there are no findings to
              record. Appoint an investigator first if the outcome should rest on
              one.
            </p>
          )}

          <div className="flex items-center gap-2">
            <input
              id="outcome-close"
              name="close_report"
              type="checkbox"
              className="size-4 rounded border-input"
            />
            <Label htmlFor="outcome-close" className="font-normal">
              Close the report as well
            </Label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record outcome"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record whether the reporter has suffered for speaking up. */
export function RetaliationCheckDialog({
  reportId,
  currentDue,
  currentReported,
  currentNote,
}: {
  reportId: string;
  currentDue: string | null;
  currentReported: boolean;
  currentNote: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useDialogForm(
    recordRetaliationCheckAction,
    "Retaliation check recorded.",
    () => setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ShieldAlert className="size-4" aria-hidden />
          Record retaliation check
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record a retaliation check</DialogTitle>
          <DialogDescription>
            Whether anything has happened to the reporter since they spoke up.
            For an anonymous report there is nobody to ask directly, so the check
            is on the working environment the concern came from.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failureMessage(state)} />
          <input type="hidden" name="report_id" value={reportId} />

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="retaliation-reported">Retaliation found</Label>
            <select
              id="retaliation-reported"
              name="retaliation_reported"
              defaultValue={currentReported ? "yes" : "no"}
              className={SELECT_CLASS}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
            <FieldErrors errors={fieldErrors(state, "retaliation_reported")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="retaliation-note">
              What the check found{" "}
              <span className="text-muted-foreground">
                (at least {REASON_MIN} characters)
              </span>
            </Label>
            <Textarea
              id="retaliation-note"
              name="retaliation_note"
              rows={4}
              required
              minLength={REASON_MIN}
              maxLength={4000}
              defaultValue={currentNote ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "retaliation_note")} />
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="retaliation-next">Next check due (optional)</Label>
            <Input
              id="retaliation-next"
              name="retaliation_check_due"
              type="date"
              defaultValue={currentDue ?? ""}
            />
            <FieldErrors errors={fieldErrors(state, "retaliation_check_due")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record check"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
