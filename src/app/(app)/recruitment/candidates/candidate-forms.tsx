"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import {
  createApplicationAction,
  createCandidateAction,
} from "@/domains/recruitment/actions";
import type { ActionResult } from "@/lib/errors";
import { Badge } from "@/components/ui/badge";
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
  CANDIDATE_SOURCE_OPTIONS,
  applicationStatusStyle,
  selectClass,
} from "../format";

export interface EmployeeOption {
  id: string;
  label: string;
}

export interface VacancyOption {
  id: string;
  label: string;
}

/**
 * Capture a candidate. Identity numbers are not collected: recruitment has no
 * use for them, and they are captured properly on the employee record if the
 * candidate is ever hired.
 */
export function NewCandidateDialog({
  companyId,
  employees,
}: {
  companyId: string;
  employees: EmployeeOption[];
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ candidateId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createCandidateAction(prev, formData);
    if (result.ok) {
      toast.success("Candidate recorded.");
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
          New candidate
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New candidate</DialogTitle>
          <DialogDescription>
            A candidate record holds personal data about someone outside the
            organisation. Record only what the hiring decision needs, and set a
            retention date so it does not outlive its purpose.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="cand-first">First name</Label>
              <Input id="cand-first" name="first_name" required maxLength={100} />
              <FieldErrors errors={field("first_name")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-surname">Surname</Label>
              <Input id="cand-surname" name="surname" required maxLength={100} />
              <FieldErrors errors={field("surname")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-reference">Reference</Label>
              <Input
                id="cand-reference"
                name="reference"
                maxLength={40}
                placeholder="CAND-0004"
              />
              <FieldErrors errors={field("reference")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="cand-email">Email</Label>
              <Input id="cand-email" name="email" type="email" maxLength={150} />
              <FieldErrors errors={field("email")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-phone">Phone</Label>
              <Input id="cand-phone" name="phone" maxLength={40} />
              <FieldErrors errors={field("phone")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-nationality">Nationality</Label>
              <Input id="cand-nationality" name="nationality" maxLength={60} />
              <FieldErrors errors={field("nationality")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="cand-source">Source</Label>
              <select
                id="cand-source"
                name="source"
                defaultValue="direct"
                className={selectClass}
              >
                {CANDIDATE_SOURCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("source")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-referrer">Referred by</Label>
              <select
                id="cand-referrer"
                name="referred_by_employee_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">Nobody</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("referred_by_employee_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="cand-employer">Current employer</Label>
              <Input id="cand-employer" name="current_employer" maxLength={150} />
              <FieldErrors errors={field("current_employer")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-job-title">Current job title</Label>
              <Input
                id="cand-job-title"
                name="current_job_title"
                maxLength={150}
              />
              <FieldErrors errors={field("current_job_title")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-qualification">Highest qualification</Label>
              <Input
                id="cand-qualification"
                name="highest_qualification"
                maxLength={150}
              />
              <FieldErrors errors={field("highest_qualification")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-2">
                <Label htmlFor="cand-experience">Years of experience</Label>
                <Input
                  id="cand-experience"
                  name="years_experience"
                  type="number"
                  min={0}
                  max={70}
                  step="0.5"
                />
                <FieldErrors errors={field("years_experience")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cand-notice">Notice period</Label>
                <Input id="cand-notice" name="notice_period" maxLength={60} />
                <FieldErrors errors={field("notice_period")} />
              </div>
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cand-linkedin">LinkedIn</Label>
            <Input id="cand-linkedin" name="linkedin_url" maxLength={300} />
            <FieldErrors errors={field("linkedin_url")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="cand-consent" name="consent_given" />
              <Label htmlFor="cand-consent" className="font-normal">
                Consent given to hold this data
              </Label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cand-retention">Retain until</Label>
              <Input id="cand-retention" name="retention_until" type="date" />
              <FieldErrors errors={field("retention_until")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cand-notes">Notes</Label>
            <Textarea
              id="cand-notes"
              name="notes"
              rows={2}
              maxLength={2000}
              placeholder="Relevant to the hiring decision only…"
            />
            <FieldErrors errors={field("notes")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save candidate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface CandidateApplicationView {
  id: string;
  vacancyId: string;
  vacancyLabel: string;
  stageName: string;
  status: string;
  screeningLabel: string;
  appliedLabel: string;
}

export interface CandidateView {
  id: string;
  name: string;
  reference: string | null;
  email: string | null;
  phone: string | null;
  nationality: string | null;
  sourceLabel: string;
  referredBy: string | null;
  currentEmployer: string | null;
  currentJobTitle: string | null;
  noticePeriod: string | null;
  highestQualification: string | null;
  experienceLabel: string;
  linkedinUrl: string | null;
  consentLabel: string;
  retentionLabel: string;
  doNotHire: boolean;
  doNotHireReason: string | null;
  isInternal: boolean;
  notes: string | null;
  createdLabel: string;
  applications: CandidateApplicationView[];
}

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <p className="text-sm break-words">{value}</p>
    </div>
  );
}

/**
 * The candidate record in full, plus the pipelines they are in. Identity
 * numbers are never loaded onto this page, let alone rendered.
 */
export function CandidateDetailDialog({
  candidate,
  vacancies,
  canManage,
}: {
  candidate: CandidateView;
  vacancies: VacancyOption[];
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ applicationId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createApplicationAction(prev, formData);
    if (result.ok) {
      toast.success("Application added to the pipeline.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const availableVacancies = vacancies.filter(
    (vacancy) =>
      !candidate.applications.some(
        (application) => application.vacancyId === vacancy.id,
      ),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          View
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{candidate.name}</DialogTitle>
          <DialogDescription>
            {candidate.reference ?? "No reference"} · {candidate.sourceLabel} ·
            recorded {candidate.createdLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {candidate.doNotHire ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              Flagged do-not-hire.
              {candidate.doNotHireReason ? ` ${candidate.doNotHireReason}` : ""}
            </p>
          ) : null}

          <dl className="grid gap-3 sm:grid-cols-2">
            <Fact label="Email" value={candidate.email} />
            <Fact label="Phone" value={candidate.phone} />
            <Fact label="Nationality" value={candidate.nationality} />
            <Fact label="Referred by" value={candidate.referredBy} />
            <Fact label="Current employer" value={candidate.currentEmployer} />
            <Fact label="Current job title" value={candidate.currentJobTitle} />
            <Fact
              label="Highest qualification"
              value={candidate.highestQualification}
            />
            <Fact label="Experience" value={candidate.experienceLabel} />
            <Fact label="Notice period" value={candidate.noticePeriod} />
            <Fact label="LinkedIn" value={candidate.linkedinUrl} />
            <Fact label="Consent" value={candidate.consentLabel} />
            <Fact label="Retention" value={candidate.retentionLabel} />
          </dl>

          {candidate.notes ? (
            <div>
              <p className="text-xs font-medium text-muted-foreground">Notes</p>
              <p className="text-sm">{candidate.notes}</p>
            </div>
          ) : null}

          <section className="grid gap-2">
            <h3 className="text-sm font-medium">Applications</h3>
            {candidate.applications.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                This candidate is not in any pipeline yet.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {candidate.applications.map((application) => {
                  const status = applicationStatusStyle(application.status);
                  return (
                    <li
                      key={application.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm">
                          <Link
                            href={`/recruitment/vacancies/${application.vacancyId}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {application.vacancyLabel}
                          </Link>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {application.stageName} · screening{" "}
                          {application.screeningLabel} · applied{" "}
                          {application.appliedLabel}
                        </p>
                      </div>
                      <Badge variant={status.variant} className={status.className}>
                        {status.label}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {canManage && !candidate.doNotHire ? (
            <form action={formAction} className="grid gap-3 rounded-lg border p-3" noValidate>
              <h3 className="text-sm font-medium">Add to a vacancy</h3>
              <FormError message={failure?.message} />
              <input type="hidden" name="candidate_id" value={candidate.id} />
              {availableVacancies.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  There is no open vacancy left for this candidate to apply to.
                </p>
              ) : (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor={`app-vacancy-${candidate.id}`}>Vacancy</Label>
                    <select
                      id={`app-vacancy-${candidate.id}`}
                      name="vacancy_id"
                      required
                      defaultValue=""
                      className={selectClass}
                    >
                      <option value="" disabled>
                        Select a vacancy…
                      </option>
                      {availableVacancies.map((vacancy) => (
                        <option key={vacancy.id} value={vacancy.id}>
                          {vacancy.label}
                        </option>
                      ))}
                    </select>
                    <FieldErrors errors={field("vacancy_id")} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={`app-reference-${candidate.id}`}>
                      Application reference
                    </Label>
                    <Input
                      id={`app-reference-${candidate.id}`}
                      name="reference"
                      maxLength={40}
                      placeholder="Optional"
                    />
                    <FieldErrors errors={field("reference")} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={`app-cover-${candidate.id}`}>Cover note</Label>
                    <Textarea
                      id={`app-cover-${candidate.id}`}
                      name="cover_note"
                      rows={2}
                      maxLength={2000}
                    />
                    <FieldErrors errors={field("cover_note")} />
                  </div>
                  <div>
                    <Button type="submit" disabled={pending}>
                      {pending ? "Adding…" : "Add application"}
                    </Button>
                  </div>
                </>
              )}
            </form>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
