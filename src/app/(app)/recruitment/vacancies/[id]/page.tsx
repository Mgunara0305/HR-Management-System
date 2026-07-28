import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ShieldAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  applicationStatusStyle,
  candidateName,
  capitalise,
  checkStatusStyle,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  formatScore,
  humanise,
  interviewStatusStyle,
  offerStatusStyle,
  plural,
  recommendationLabel,
  salaryRangeLabel,
  screeningOutcomeStyle,
  vacancyStatusStyle,
} from "../../format";
import {
  ConvertCandidateButton,
  CreateOfferDialog,
  EditVacancyDialog,
  InterviewOutcomeDialog,
  MoveStageDialog,
  NewJobPostingDialog,
  OfferDecisionActions,
  PublishPostingButton,
  RecordCheckDialog,
  RecordScreeningDialog,
  ScheduleInterviewDialog,
  SubmitScorecardDialog,
  type CriterionOption,
  type EmployeeOption,
  type StageOption,
} from "./pipeline-actions";

export const metadata: Metadata = { title: "Vacancy" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value ?? "—"}</dd>
    </div>
  );
}

export default async function VacancyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.RECRUITMENT_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: vacancy } = await supabase
    .from("vacancies")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides vacancies outside the caller's recruitment scope; treat them
  // as missing rather than as forbidden.
  if (!vacancy) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.RECRUITMENT_MANAGE);
  const canApprove = ctx.permissions.has(PERMISSIONS.RECRUITMENT_APPROVE);
  // Conversion creates an employee record, so the database asks for the
  // employee permission as well as the recruitment one.
  const canConvert = canManage && ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE);

  const [
    { data: request },
    { data: postings },
    { data: stages },
    { data: applications },
    { data: employees },
    { data: criteria },
    { data: departments },
    { data: branches },
    { data: positions },
    { data: grades },
  ] = await Promise.all([
    vacancy.workforce_request_id
      ? supabase
          .from("workforce_requests")
          .select("id, reference, headcount, status, justification, decided_at")
          .eq("id", vacancy.workforce_request_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("job_postings")
      .select("*")
      .eq("vacancy_id", vacancy.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("recruitment_stages")
      .select("id, name, stage_order, stage_kind, is_terminal, requires_score")
      .or(`company_id.eq.${vacancy.company_id},company_id.is.null`)
      .eq("is_archived", false)
      .order("stage_order"),
    supabase
      .from("applications")
      .select("*")
      .eq("vacancy_id", vacancy.id)
      .order("applied_at", { ascending: false }),
    supabase
      .from("employees")
      .select("id, first_name, surname, employee_number")
      .eq("company_id", vacancy.company_id)
      .eq("record_status", "active")
      .order("surname")
      .limit(500),
    supabase
      .from("interview_criteria")
      .select("id, code, name, description, weight, max_score, sort_order")
      .or(`company_id.eq.${vacancy.company_id},company_id.is.null`)
      .eq("is_archived", false)
      .order("sort_order"),
    supabase.from("departments").select("id, name").eq("company_id", vacancy.company_id),
    supabase.from("branches").select("id, name").eq("company_id", vacancy.company_id),
    supabase
      .from("positions")
      .select("id, code, title")
      .eq("company_id", vacancy.company_id),
    supabase
      .from("job_grades")
      .select("id, code, name")
      .eq("company_id", vacancy.company_id),
  ]);

  const applicationRows = applications ?? [];
  const stageRows = stages ?? [];
  const postingRows = postings ?? [];
  const applicationIds = applicationRows.map((application) => application.id);
  const candidateIds = [
    ...new Set(applicationRows.map((application) => application.candidate_id)),
  ];

  const [
    { data: candidates },
    { data: screenings },
    { data: interviews },
    { data: checks },
    { data: offers },
  ] = await Promise.all([
    candidateIds.length
      ? supabase
          .from("candidates")
          .select(
            "id, reference, first_name, surname, email, phone, current_employer, current_job_title, years_experience, source, is_internal, do_not_hire",
          )
          .in("id", candidateIds)
      : Promise.resolve({ data: [] }),
    applicationIds.length
      ? supabase
          .from("application_screenings")
          .select("*")
          .in("application_id", applicationIds)
          .order("screened_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    applicationIds.length
      ? supabase
          .from("interviews")
          .select("*")
          .in("application_id", applicationIds)
          .order("round_number")
      : Promise.resolve({ data: [] }),
    applicationIds.length
      ? supabase
          .from("background_checks")
          .select("*")
          .in("application_id", applicationIds)
          .order("created_at")
      : Promise.resolve({ data: [] }),
    applicationIds.length
      ? supabase
          .from("job_offers")
          .select("*")
          .in("application_id", applicationIds)
          .order("version", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const interviewRows = interviews ?? [];
  const interviewIds = interviewRows.map((interview) => interview.id);

  const [{ data: panellists }, { data: scorecards }] = await Promise.all([
    interviewIds.length
      ? supabase
          .from("interview_panellists")
          .select("*")
          .in("interview_id", interviewIds)
      : Promise.resolve({ data: [] }),
    interviewIds.length
      ? supabase
          .from("interview_scorecards")
          .select("*")
          .in("interview_id", interviewIds)
          .order("submitted_at")
      : Promise.resolve({ data: [] }),
  ]);

  const scorecardRows = scorecards ?? [];
  const { data: scores } = scorecardRows.length
    ? await supabase
        .from("interview_scores")
        .select("*")
        .in(
          "scorecard_id",
          scorecardRows.map((scorecard) => scorecard.id),
        )
    : { data: [] };

  // Indexes -----------------------------------------------------------------
  const candidateById = new Map(
    (candidates ?? []).map((candidate) => [candidate.id, candidate]),
  );
  const employeeNameById = new Map(
    (employees ?? []).map((employee) => [
      employee.id,
      `${employee.first_name} ${employee.surname}`,
    ]),
  );
  const departmentNameById = new Map(
    (departments ?? []).map((department) => [department.id, department.name]),
  );
  const branchNameById = new Map(
    (branches ?? []).map((branch) => [branch.id, branch.name]),
  );
  const positionLabelById = new Map(
    (positions ?? []).map((position) => [
      position.id,
      `${position.code} — ${position.title}`,
    ]),
  );
  const gradeLabelById = new Map(
    (grades ?? []).map((grade) => [grade.id, `${grade.code} — ${grade.name}`]),
  );
  const criterionById = new Map(
    (criteria ?? []).map((criterion) => [criterion.id, criterion]),
  );

  const groupBy = <T,>(rows: T[], key: (row: T) => string): Map<string, T[]> => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const existing = map.get(key(row));
      if (existing) existing.push(row);
      else map.set(key(row), [row]);
    }
    return map;
  };

  const screeningsByApplication = groupBy(
    screenings ?? [],
    (row) => row.application_id,
  );
  const interviewsByApplication = groupBy(
    interviewRows,
    (row) => row.application_id,
  );
  const checksByApplication = groupBy(checks ?? [], (row) => row.application_id);
  const offersByApplication = groupBy(offers ?? [], (row) => row.application_id);
  const panellistsByInterview = groupBy(
    panellists ?? [],
    (row) => row.interview_id,
  );
  const scorecardsByInterview = groupBy(
    scorecardRows,
    (row) => row.interview_id,
  );
  const scoresByScorecard = groupBy(scores ?? [], (row) => row.scorecard_id);

  const stageOptions: StageOption[] = stageRows.map((stage) => ({
    id: stage.id,
    name: stage.name,
    kind: stage.stage_kind,
  }));
  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employee.first_name} ${employee.surname}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));
  const criterionOptions: CriterionOption[] = (criteria ?? []).map((criterion) => ({
    id: criterion.id,
    code: criterion.code,
    name: criterion.name,
    description: criterion.description,
    weight: Number(criterion.weight),
    maxScore: Number(criterion.max_score),
  }));

  const status = vacancyStatusStyle(vacancy.status);
  const salary = salaryRangeLabel(vacancy);
  const liveApplications = applicationRows.filter(
    (application) =>
      application.status === "active" || application.status === "offered",
  ).length;

  return (
    <div>
      <PageHeader
        title={vacancy.reference ?? vacancy.title}
        description={`${vacancy.title} · ${plural(applicationRows.length, "applicant")} · ${liveApplications} still in play`}
      >
        <Button asChild variant="ghost">
          <Link href="/recruitment">← Recruitment</Link>
        </Button>
        {canManage ? (
          <EditVacancyDialog
            vacancy={{
              id: vacancy.id,
              title: vacancy.title,
              employmentType: vacancy.employment_type,
              headcount: vacancy.headcount,
              hiringManagerId: vacancy.hiring_manager_id,
              recruiterId: vacancy.recruiter_id,
              summary: vacancy.summary,
              responsibilities: vacancy.responsibilities,
              requirements: vacancy.requirements,
              minSalary: vacancy.min_salary === null ? null : String(vacancy.min_salary),
              maxSalary: vacancy.max_salary === null ? null : String(vacancy.max_salary),
              salaryCurrency: vacancy.salary_currency,
              salaryVisible: vacancy.salary_visible,
              targetStartDate: vacancy.target_start_date,
              closedOn: vacancy.closed_on,
              status: vacancy.status,
              closeReason: vacancy.close_reason,
            }}
            employees={employeeOptions}
          />
        ) : null}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">
          {capitalise(humanise(vacancy.employment_type))}
        </Badge>
        <Badge variant="outline">
          {vacancy.filled_count}/{vacancy.headcount} filled
        </Badge>
        <span className="text-sm text-muted-foreground">
          {salary ?? "Salary range not advertised on this vacancy"}
        </span>
      </div>

      <div className="grid gap-6">
        {/* Vacancy detail */}
        <Card>
          <CardHeader>
            <CardTitle>Vacancy</CardTitle>
            <CardDescription>
              {request
                ? `Opened against workforce request ${request.reference ?? request.id} (${plural(request.headcount, "post")} approved${request.decided_at ? ` on ${formatDate(request.decided_at)}` : ""}).`
                : "This vacancy has no workforce request attached."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Fact
                label="Department"
                value={
                  vacancy.department_id
                    ? (departmentNameById.get(vacancy.department_id) ?? null)
                    : null
                }
              />
              <Fact
                label="Branch"
                value={
                  vacancy.branch_id
                    ? (branchNameById.get(vacancy.branch_id) ?? null)
                    : null
                }
              />
              <Fact
                label="Position"
                value={
                  vacancy.position_id
                    ? (positionLabelById.get(vacancy.position_id) ?? null)
                    : null
                }
              />
              <Fact
                label="Grade"
                value={
                  vacancy.grade_id
                    ? (gradeLabelById.get(vacancy.grade_id) ?? null)
                    : null
                }
              />
              <Fact
                label="Hiring manager"
                value={
                  vacancy.hiring_manager_id
                    ? (employeeNameById.get(vacancy.hiring_manager_id) ?? null)
                    : null
                }
              />
              <Fact
                label="Recruiter"
                value={
                  vacancy.recruiter_id
                    ? (employeeNameById.get(vacancy.recruiter_id) ?? null)
                    : null
                }
              />
              <Fact label="Opened" value={formatDate(vacancy.opened_on)} />
              <Fact
                label="Target start"
                value={formatDate(vacancy.target_start_date)}
              />
            </dl>

            {vacancy.summary ? (
              <div className="mt-4">
                <h3 className="text-sm font-medium">Summary</h3>
                <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">
                  {vacancy.summary}
                </p>
              </div>
            ) : null}
            {vacancy.responsibilities ? (
              <div className="mt-4">
                <h3 className="text-sm font-medium">Responsibilities</h3>
                <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">
                  {vacancy.responsibilities}
                </p>
              </div>
            ) : null}
            {vacancy.requirements ? (
              <div className="mt-4">
                <h3 className="text-sm font-medium">Requirements</h3>
                <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">
                  {vacancy.requirements}
                </p>
              </div>
            ) : null}
            {vacancy.close_reason ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Closed {formatDate(vacancy.closed_on)} — {vacancy.close_reason}
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Adverts */}
        <Card>
          <CardHeader>
            <CardTitle>Adverts</CardTitle>
            <CardDescription>
              A vacancy can be advertised on several channels. Nothing is
              visible until it has been published.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {postingRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No advert has been written for this vacancy yet.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {postingRows.map((posting) => (
                    <li
                      key={posting.id}
                      className="flex flex-wrap items-start justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {posting.advert_title ?? "Untitled advert"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {capitalise(humanise(posting.channel))}
                          {posting.channel_name ? ` · ${posting.channel_name}` : ""}
                          {posting.opens_on || posting.closes_on
                            ? ` · ${formatDate(posting.opens_on)} – ${formatDate(posting.closes_on)}`
                            : ""}
                          {posting.published_at
                            ? ` · published ${formatDateTime(posting.published_at)}`
                            : ""}
                        </p>
                        {posting.advert_body ? (
                          <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">
                            {posting.advert_body}
                          </p>
                        ) : null}
                        {posting.external_url ? (
                          <p className="mt-1 text-xs break-all text-muted-foreground">
                            {posting.external_url}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          variant={posting.is_published ? "secondary" : "outline"}
                        >
                          {posting.is_published ? "Published" : "Draft"}
                        </Badge>
                        {canManage && !posting.is_published ? (
                          <PublishPostingButton postingId={posting.id} />
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {canManage ? (
                <div>
                  <NewJobPostingDialog vacancyId={vacancy.id} />
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Pipeline */}
        <Card>
          <CardHeader>
            <CardTitle>Pipeline</CardTitle>
            <CardDescription>
              Applications grouped by the configured stages, in stage order.
              Moving someone is recorded in an append-only stage history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {applicationRows.length === 0 ? (
              <EmptyState
                title="No applicants"
                description={
                  canManage
                    ? "Add a candidate to this vacancy from the candidates page to start the pipeline."
                    : "Nobody has applied to this vacancy yet."
                }
              >
                <Button asChild variant="outline">
                  <Link href="/recruitment/candidates">Candidates</Link>
                </Button>
              </EmptyState>
            ) : (
              <div className="grid gap-4">
                {[
                  ...stageRows.map((stage) => ({
                    id: stage.id as string | null,
                    name: stage.name,
                    kind: stage.stage_kind,
                  })),
                  { id: null, name: "Not in a stage", kind: "other" },
                ].map((stage) => {
                  const inStage = applicationRows.filter(
                    (application) => application.stage_id === stage.id,
                  );
                  if (inStage.length === 0) return null;
                  return (
                    <section key={stage.id ?? "unassigned"} className="grid gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-medium">
                        {stage.name}
                        <span className="text-muted-foreground">
                          {plural(inStage.length, "applicant")}
                        </span>
                      </h3>
                      <ul className="divide-y rounded-lg border">
                        {inStage.map((application) => {
                          const candidate = candidateById.get(
                            application.candidate_id,
                          );
                          const applicationStatus = applicationStatusStyle(
                            application.status,
                          );
                          return (
                            <li
                              key={application.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium">
                                  {candidateName(candidate)}
                                  {candidate?.reference ? (
                                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                                      {candidate.reference}
                                    </span>
                                  ) : null}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {application.reference
                                    ? `${application.reference} · `
                                    : ""}
                                  screening {formatScore(application.screening_score)}
                                  {application.overall_score !== null
                                    ? ` · interview ${formatScore(application.overall_score)}`
                                    : ""}{" "}
                                  · applied {formatDate(application.applied_at)}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <Badge
                                  variant={applicationStatus.variant}
                                  className={applicationStatus.className}
                                >
                                  {applicationStatus.label}
                                </Badge>
                                {canManage && stageOptions.length > 0 ? (
                                  <MoveStageDialog
                                    applicationId={application.id}
                                    candidateLabel={candidateName(candidate)}
                                    currentStageId={application.stage_id}
                                    stages={stageOptions}
                                  />
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Per-application detail */}
        {applicationRows.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Applications</CardTitle>
              <CardDescription>
                Expand an applicant for their screening, interviews and
                scorecards, background checks and offer.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Everything below is confidential personal data about people
                  outside the organisation, kept under the consent recorded on
                  each candidate.
                </span>
              </div>

              <div className="mt-3 overflow-hidden rounded-lg border">
                {applicationRows.map((application) => {
                  const candidate = candidateById.get(application.candidate_id);
                  const name = candidateName(candidate);
                  const applicationStatus = applicationStatusStyle(
                    application.status,
                  );
                  const applicationScreenings =
                    screeningsByApplication.get(application.id) ?? [];
                  const applicationInterviews =
                    interviewsByApplication.get(application.id) ?? [];
                  const applicationChecks =
                    checksByApplication.get(application.id) ?? [];
                  const applicationOffers =
                    offersByApplication.get(application.id) ?? [];
                  const liveOffer = applicationOffers.find((offer) =>
                    ["draft", "pending_approval", "approved", "issued", "accepted"].includes(
                      offer.status,
                    ),
                  );
                  const acceptedOffer = applicationOffers.find(
                    (offer) => offer.status === "accepted",
                  );
                  const nextRound =
                    applicationInterviews.reduce(
                      (highest, interview) =>
                        Math.max(highest, interview.round_number),
                      0,
                    ) + 1;

                  return (
                    <details
                      key={application.id}
                      className="group border-b last:border-b-0"
                    >
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
                        <span className="flex items-center gap-2">
                          <ChevronRight
                            className="size-3.5 shrink-0 transition-transform group-open:rotate-90"
                            aria-hidden
                          />
                          <span className="font-medium">{name}</span>
                          <span className="text-xs text-muted-foreground">
                            screening {formatScore(application.screening_score)} ·{" "}
                            {plural(applicationInterviews.length, "interview")} ·{" "}
                            {plural(applicationOffers.length, "offer")}
                          </span>
                        </span>
                        <Badge
                          variant={applicationStatus.variant}
                          className={applicationStatus.className}
                        >
                          {applicationStatus.label}
                        </Badge>
                      </summary>

                      <div className="grid gap-5 bg-muted/20 px-3 py-3">
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <Fact
                            label="Candidate reference"
                            value={candidate?.reference ?? null}
                          />
                          <Fact label="Email" value={candidate?.email ?? null} />
                          <Fact label="Phone" value={candidate?.phone ?? null} />
                          <Fact
                            label="Experience"
                            value={
                              candidate?.years_experience === null ||
                              candidate?.years_experience === undefined
                                ? null
                                : `${formatQuantity(candidate.years_experience, 1)} years`
                            }
                          />
                        </div>
                        {application.cover_note ? (
                          <p className="text-sm whitespace-pre-line text-muted-foreground">
                            {application.cover_note}
                          </p>
                        ) : null}
                        {application.rejection_reason ? (
                          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                            Not taken forward{" "}
                            {application.rejected_at
                              ? `on ${formatDate(application.rejected_at)}`
                              : ""}{" "}
                            — {application.rejection_reason}
                          </p>
                        ) : null}

                        {/* Screening */}
                        <section className="grid gap-2">
                          <h4 className="text-sm font-medium">Screening</h4>
                          {applicationScreenings.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              No screening recorded.
                            </p>
                          ) : (
                            <ul className="divide-y rounded-md border bg-background">
                              {applicationScreenings.map((screening) => {
                                const outcome = screeningOutcomeStyle(
                                  screening.outcome,
                                );
                                return (
                                  <li
                                    key={screening.id}
                                    className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm"
                                  >
                                    <div className="min-w-0">
                                      <p>
                                        {formatScore(screening.score)} ·{" "}
                                        {screening.meets_minimum
                                          ? "Meets the minimum"
                                          : "Below the minimum"}
                                      </p>
                                      <p className="text-xs text-muted-foreground">
                                        {formatDateTime(screening.screened_at)}
                                      </p>
                                      {screening.notes ? (
                                        <p className="mt-1 text-muted-foreground">
                                          {screening.notes}
                                        </p>
                                      ) : null}
                                      {screening.reject_reason ? (
                                        <p className="mt-1 text-muted-foreground">
                                          Rejected: {screening.reject_reason}
                                        </p>
                                      ) : null}
                                    </div>
                                    <Badge
                                      variant={outcome.variant}
                                      className={outcome.className}
                                    >
                                      {outcome.label}
                                    </Badge>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {canManage ? (
                            <div>
                              <RecordScreeningDialog
                                applicationId={application.id}
                                candidateLabel={name}
                              />
                            </div>
                          ) : null}
                        </section>

                        {/* Interviews and scorecards */}
                        <section className="grid gap-2">
                          <h4 className="text-sm font-medium">Interviews</h4>
                          {applicationInterviews.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              No interview has been scheduled.
                            </p>
                          ) : (
                            <div className="grid gap-3">
                              {applicationInterviews.map((interview) => {
                                const interviewStatus = interviewStatusStyle(
                                  interview.status,
                                );
                                const panel =
                                  panellistsByInterview.get(interview.id) ?? [];
                                const cards =
                                  scorecardsByInterview.get(interview.id) ?? [];
                                const interviewLabel = `Round ${interview.round_number} · ${capitalise(humanise(interview.interview_type))} · ${name}`;
                                return (
                                  <div
                                    key={interview.id}
                                    className="rounded-md border bg-background"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2 border-b px-3 py-2">
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium">
                                          Round {interview.round_number} ·{" "}
                                          {capitalise(
                                            humanise(interview.interview_type),
                                          )}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          {formatDateTime(interview.scheduled_start)}
                                          {interview.scheduled_end
                                            ? ` – ${formatDateTime(interview.scheduled_end)}`
                                            : ""}
                                          {interview.location
                                            ? ` · ${interview.location}`
                                            : ""}
                                          {interview.meeting_link
                                            ? ` · ${interview.meeting_link}`
                                            : ""}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          Panel:{" "}
                                          {panel.length === 0
                                            ? "nobody recorded"
                                            : panel
                                                .map(
                                                  (member) =>
                                                    `${
                                                      member.employee_id
                                                        ? (employeeNameById.get(
                                                            member.employee_id,
                                                          ) ?? "An employee")
                                                        : (member.external_name ??
                                                          "External panellist")
                                                    }${member.is_lead ? " (lead)" : ""}${
                                                      member.has_submitted
                                                        ? ""
                                                        : " — no scorecard yet"
                                                    }`,
                                                )
                                                .join(", ")}
                                        </p>
                                      </div>
                                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                                        {interview.overall_score !== null ? (
                                          <Badge variant="outline">
                                            Overall{" "}
                                            {formatScore(interview.overall_score)}
                                          </Badge>
                                        ) : null}
                                        {interview.outcome ? (
                                          <Badge variant="outline">
                                            {capitalise(humanise(interview.outcome))}
                                          </Badge>
                                        ) : null}
                                        <Badge
                                          variant={interviewStatus.variant}
                                          className={interviewStatus.className}
                                        >
                                          {interviewStatus.label}
                                        </Badge>
                                      </div>
                                    </div>

                                    {interview.summary ? (
                                      <p className="border-b px-3 py-2 text-sm text-muted-foreground">
                                        {interview.summary}
                                      </p>
                                    ) : null}

                                    {cards.length === 0 ? (
                                      <p className="px-3 py-2 text-sm text-muted-foreground">
                                        No scorecard has been filed.
                                      </p>
                                    ) : (
                                      <div className="grid gap-3 px-3 py-2">
                                        {cards.map((card) => {
                                          const cardScores =
                                            scoresByScorecard.get(card.id) ?? [];
                                          const panellist = panel.find(
                                            (member) => member.id === card.panellist_id,
                                          );
                                          return (
                                            <div key={card.id} className="grid gap-2">
                                              <div className="flex flex-wrap items-center justify-between gap-2">
                                                <p className="text-sm font-medium">
                                                  {panellist?.employee_id
                                                    ? (employeeNameById.get(
                                                        panellist.employee_id,
                                                      ) ?? "A panel member")
                                                    : (panellist?.external_name ??
                                                      "Unattributed scorecard")}
                                                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                                                    {recommendationLabel(
                                                      card.recommendation,
                                                    )}{" "}
                                                    · filed{" "}
                                                    {formatDateTime(card.submitted_at)}
                                                  </span>
                                                </p>
                                                <Badge variant="secondary">
                                                  Weighted{" "}
                                                  {formatScore(card.weighted_score)}
                                                </Badge>
                                              </div>
                                              {cardScores.length > 0 ? (
                                                <div className="overflow-x-auto rounded-md border">
                                                  <Table>
                                                    <TableHeader>
                                                      <TableRow>
                                                        <TableHead>Criterion</TableHead>
                                                        <TableHead className="text-right">
                                                          Weight
                                                        </TableHead>
                                                        <TableHead className="text-right">
                                                          Score
                                                        </TableHead>
                                                        <TableHead>Evidence</TableHead>
                                                      </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                      {cardScores.map((line) => {
                                                        const criterion =
                                                          criterionById.get(
                                                            line.criterion_id,
                                                          );
                                                        return (
                                                          <TableRow key={line.id}>
                                                            <TableCell>
                                                              {criterion?.name ??
                                                                "Unknown criterion"}
                                                            </TableCell>
                                                            <TableCell className="text-right tabular-nums">
                                                              {criterion
                                                                ? formatQuantity(
                                                                    criterion.weight,
                                                                    2,
                                                                  )
                                                                : "—"}
                                                            </TableCell>
                                                            <TableCell className="text-right tabular-nums">
                                                              {formatQuantity(
                                                                line.score,
                                                                2,
                                                              )}
                                                              {criterion
                                                                ? ` / ${formatQuantity(criterion.max_score, 0)}`
                                                                : ""}
                                                            </TableCell>
                                                            <TableCell className="text-muted-foreground">
                                                              {line.comment ?? "—"}
                                                            </TableCell>
                                                          </TableRow>
                                                        );
                                                      })}
                                                    </TableBody>
                                                  </Table>
                                                </div>
                                              ) : null}
                                              {card.strengths ? (
                                                <p className="text-sm">
                                                  <span className="text-muted-foreground">
                                                    Strengths:{" "}
                                                  </span>
                                                  {card.strengths}
                                                </p>
                                              ) : null}
                                              {card.concerns ? (
                                                <p className="text-sm">
                                                  <span className="text-muted-foreground">
                                                    Concerns:{" "}
                                                  </span>
                                                  {card.concerns}
                                                </p>
                                              ) : null}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {canManage ? (
                                      <div className="flex flex-wrap gap-2 border-t px-3 py-2">
                                        <SubmitScorecardDialog
                                          interviewId={interview.id}
                                          label={interviewLabel}
                                          panellists={panel.map((member) => ({
                                            id: member.id,
                                            label: member.employee_id
                                              ? (employeeNameById.get(
                                                  member.employee_id,
                                                ) ?? "An employee")
                                              : (member.external_name ??
                                                "External panellist"),
                                            hasSubmitted: member.has_submitted,
                                          }))}
                                          criteria={criterionOptions}
                                        />
                                        <InterviewOutcomeDialog
                                          interviewId={interview.id}
                                          label={interviewLabel}
                                        />
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {canManage ? (
                            <div>
                              <ScheduleInterviewDialog
                                applicationId={application.id}
                                candidateLabel={name}
                                nextRound={nextRound}
                                stages={stageOptions}
                                employees={employeeOptions}
                              />
                            </div>
                          ) : null}
                        </section>

                        {/* Background checks */}
                        <section className="grid gap-2">
                          <h4 className="text-sm font-medium">
                            Background and reference checks
                          </h4>
                          {applicationChecks.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              No checks recorded.
                            </p>
                          ) : (
                            <ul className="divide-y rounded-md border bg-background">
                              {applicationChecks.map((check) => {
                                const checkStatus = checkStatusStyle(check.status);
                                return (
                                  <li
                                    key={check.id}
                                    className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm"
                                  >
                                    <div className="min-w-0">
                                      <p>
                                        {capitalise(humanise(check.check_type))}
                                        {check.provider ? ` · ${check.provider}` : ""}
                                      </p>
                                      <p className="text-xs text-muted-foreground">
                                        Requested {formatDateTime(check.requested_at)}
                                        {check.completed_at
                                          ? ` · completed ${formatDateTime(check.completed_at)}`
                                          : ""}
                                      </p>
                                      {check.outcome_note ? (
                                        <p className="mt-1 text-muted-foreground">
                                          {check.outcome_note}
                                        </p>
                                      ) : null}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                      <Badge
                                        variant={checkStatus.variant}
                                        className={checkStatus.className}
                                      >
                                        {checkStatus.label}
                                      </Badge>
                                      {canManage ? (
                                        <RecordCheckDialog
                                          applicationId={application.id}
                                          candidateLabel={name}
                                          check={{
                                            id: check.id,
                                            checkType: check.check_type,
                                            provider: check.provider,
                                            status: check.status,
                                            outcomeNote: check.outcome_note,
                                          }}
                                        />
                                      ) : null}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {canManage ? (
                            <div>
                              <RecordCheckDialog
                                applicationId={application.id}
                                candidateLabel={name}
                              />
                            </div>
                          ) : null}
                        </section>

                        {/* Offer */}
                        <section className="grid gap-2">
                          <h4 className="text-sm font-medium">Offer</h4>
                          {applicationOffers.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              No offer has been raised.
                            </p>
                          ) : (
                            <ul className="divide-y rounded-md border bg-background">
                              {applicationOffers.map((offer) => {
                                const offerStatus = offerStatusStyle(offer.status);
                                return (
                                  <li key={offer.id} className="grid gap-2 px-3 py-2">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium">
                                          {offer.reference ?? "No reference"} · v
                                          {offer.version} · {offer.job_title}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          {offer.basic_salary !== null
                                            ? `${formatMoney(offer.basic_salary, offer.currency_code ?? "")}${
                                                offer.pay_frequency
                                                  ? ` ${offer.pay_frequency}`
                                                  : ""
                                              } · `
                                            : ""}
                                          {capitalise(humanise(offer.employment_type))}
                                          {offer.probation_months !== null
                                            ? ` · ${plural(offer.probation_months, "month")} probation`
                                            : ""}
                                          {offer.proposed_start_date
                                            ? ` · starts ${formatDate(offer.proposed_start_date)}`
                                            : ""}
                                          {offer.expires_on
                                            ? ` · expires ${formatDate(offer.expires_on)}`
                                            : ""}
                                        </p>
                                        {offer.conditions ? (
                                          <p className="mt-1 text-sm text-muted-foreground">
                                            {offer.conditions}
                                          </p>
                                        ) : null}
                                        {offer.benefits_summary ? (
                                          <p className="mt-1 text-sm text-muted-foreground">
                                            {offer.benefits_summary}
                                          </p>
                                        ) : null}
                                        {offer.decline_reason ? (
                                          <p className="mt-1 text-sm text-muted-foreground">
                                            {offer.decline_reason}
                                          </p>
                                        ) : null}
                                        <p className="mt-1 text-xs text-muted-foreground">
                                          {offer.approved_at
                                            ? `Approved ${formatDateTime(offer.approved_at)}. `
                                            : ""}
                                          {offer.issued_at
                                            ? `Issued ${formatDateTime(offer.issued_at)} — salary, title and start date are frozen. `
                                            : ""}
                                          {offer.responded_at
                                            ? `Responded ${formatDateTime(offer.responded_at)}.`
                                            : ""}
                                        </p>
                                      </div>
                                      <Badge
                                        variant={offerStatus.variant}
                                        className={offerStatus.className}
                                      >
                                        {offerStatus.label}
                                      </Badge>
                                    </div>
                                    {offer.id === liveOffer?.id ? (
                                      <OfferDecisionActions
                                        offerId={offer.id}
                                        status={offer.status}
                                        canApprove={canApprove}
                                        canManage={canManage}
                                      />
                                    ) : null}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {canManage && !liveOffer && application.status !== "hired" ? (
                              <CreateOfferDialog
                                candidateLabel={name}
                                defaults={{
                                  applicationId: application.id,
                                  suggestedReference: `OFF-${new Date().getFullYear()}-${(
                                    candidate?.reference ?? application.id.slice(0, 4)
                                  ).slice(-4)}`,
                                  jobTitle: vacancy.title,
                                  employmentType: vacancy.employment_type,
                                  positionId: vacancy.position_id,
                                  gradeId: vacancy.grade_id,
                                  departmentId: vacancy.department_id,
                                  branchId: vacancy.branch_id,
                                  currencyCode: vacancy.salary_currency,
                                  proposedStartDate: vacancy.target_start_date,
                                }}
                              />
                            ) : null}
                            {acceptedOffer && application.status !== "hired" ? (
                              canConvert ? (
                                <ConvertCandidateButton
                                  applicationId={application.id}
                                />
                              ) : (
                                <p className="text-sm text-muted-foreground">
                                  This offer has been accepted. Creating the
                                  employee record needs the employee management
                                  permission.
                                </p>
                              )
                            ) : null}
                            {application.converted_employee_id ? (
                              <Button asChild variant="outline" size="xs">
                                <Link
                                  href={`/employees/${application.converted_employee_id}`}
                                >
                                  Open employee record
                                </Link>
                              </Button>
                            ) : null}
                          </div>
                        </section>
                      </div>
                    </details>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
