import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/data/data-table";
import {
  CANDIDATE_SOURCE_OPTIONS,
  candidateName,
  capitalise,
  formatDate,
  formatQuantity,
  humanise,
  formatScore,
} from "../format";
import {
  CandidateDetailDialog,
  NewCandidateDialog,
  type CandidateView,
  type EmployeeOption,
  type VacancyOption,
} from "./candidate-forms";

export const metadata: Metadata = { title: "Candidates" };

const SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  CANDIDATE_SOURCE_OPTIONS.map((option) => [option.value, option.label]),
);

export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.RECRUITMENT_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.RECRUITMENT_MANAGE);
  const supabase = await getServerSupabase();

  // Wildcards and the separators PostgREST uses inside `or` are stripped so a
  // search term can only ever be a search term.
  const search = (params.q ?? "").replace(/[%_(),]/g, "").trim();

  let candidateQuery = supabase
    .from("candidates")
    .select(
      "id, reference, first_name, surname, email, phone, nationality, source, referred_by_employee_id, current_employer, current_job_title, notice_period, highest_qualification, years_experience, linkedin_url, consent_given, consent_at, retention_until, do_not_hire, do_not_hire_reason, is_internal, notes, created_at",
    )
    .eq("company_id", activeCompany.id)
    .order("surname")
    .order("first_name")
    .limit(200);
  if (search) {
    candidateQuery = candidateQuery.or(
      `first_name.ilike.%${search}%,surname.ilike.%${search}%,reference.ilike.%${search}%,email.ilike.%${search}%,current_employer.ilike.%${search}%`,
    );
  }

  const [{ data: candidates }, { data: vacancies }, { data: employees }, { data: stages }] =
    await Promise.all([
      candidateQuery,
      supabase
        .from("vacancies")
        .select("id, reference, title, status")
        .eq("company_id", activeCompany.id)
        .order("reference"),
      supabase
        .from("employees")
        .select("id, first_name, surname, employee_number")
        .eq("company_id", activeCompany.id)
        .eq("record_status", "active")
        .order("surname")
        .limit(500),
      supabase
        .from("recruitment_stages")
        .select("id, name, stage_order")
        .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
        .eq("is_archived", false)
        .order("stage_order"),
    ]);

  const candidateRows = candidates ?? [];
  const vacancyRows = vacancies ?? [];

  const candidateIds = candidateRows.map((candidate) => candidate.id);
  const { data: applications } = candidateIds.length
    ? await supabase
        .from("applications")
        .select(
          "id, vacancy_id, candidate_id, stage_id, status, applied_at, screening_score",
        )
        .in("candidate_id", candidateIds)
        .order("applied_at", { ascending: false })
    : { data: [] };

  const applicationRows = applications ?? [];
  const vacancyById = new Map(vacancyRows.map((vacancy) => [vacancy.id, vacancy]));
  const stageNameById = new Map(
    (stages ?? []).map((stage) => [stage.id, stage.name]),
  );
  const employeeNameById = new Map(
    (employees ?? []).map((employee) => [
      employee.id,
      `${employee.first_name} ${employee.surname}`,
    ]),
  );

  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employee.first_name} ${employee.surname}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));
  const vacancyOptions: VacancyOption[] = vacancyRows
    .filter((vacancy) => vacancy.status === "open")
    .map((vacancy) => ({
      id: vacancy.id,
      label: `${vacancy.reference ?? "No reference"} — ${vacancy.title}`,
    }));

  const applicationsByCandidate = new Map<string, typeof applicationRows>();
  for (const application of applicationRows) {
    const existing = applicationsByCandidate.get(application.candidate_id);
    if (existing) existing.push(application);
    else applicationsByCandidate.set(application.candidate_id, [application]);
  }

  const toView = (candidate: (typeof candidateRows)[number]): CandidateView => ({
    id: candidate.id,
    name: candidateName(candidate),
    reference: candidate.reference,
    email: candidate.email,
    phone: candidate.phone,
    nationality: candidate.nationality,
    sourceLabel: SOURCE_LABELS[candidate.source] ?? capitalise(humanise(candidate.source)),
    referredBy: candidate.referred_by_employee_id
      ? (employeeNameById.get(candidate.referred_by_employee_id) ?? "An employee")
      : null,
    currentEmployer: candidate.current_employer,
    currentJobTitle: candidate.current_job_title,
    noticePeriod: candidate.notice_period,
    highestQualification: candidate.highest_qualification,
    experienceLabel:
      candidate.years_experience === null
        ? "—"
        : `${formatQuantity(candidate.years_experience, 1)} years`,
    linkedinUrl: candidate.linkedin_url,
    consentLabel: candidate.consent_given
      ? `Given ${formatDate(candidate.consent_at)}`
      : "Not recorded",
    retentionLabel: candidate.retention_until
      ? `Until ${formatDate(candidate.retention_until)}`
      : "No retention date set",
    doNotHire: candidate.do_not_hire,
    doNotHireReason: candidate.do_not_hire_reason,
    isInternal: candidate.is_internal,
    notes: candidate.notes,
    createdLabel: formatDate(candidate.created_at),
    applications: (applicationsByCandidate.get(candidate.id) ?? []).map(
      (application) => {
        const vacancy = vacancyById.get(application.vacancy_id);
        return {
          id: application.id,
          vacancyId: application.vacancy_id,
          vacancyLabel: vacancy
            ? `${vacancy.reference ?? "No reference"} — ${vacancy.title}`
            : "Vacancy unavailable",
          stageName: application.stage_id
            ? (stageNameById.get(application.stage_id) ?? "Unknown stage")
            : "Not in a stage",
          status: application.status,
          screeningLabel: formatScore(application.screening_score),
          appliedLabel: formatDate(application.applied_at),
        };
      },
    ),
  });

  return (
    <div>
      <PageHeader
        title="Candidates"
        description={`People who have applied, or been sourced, for roles at ${activeCompany.name}.`}
      >
        <Button asChild variant="ghost">
          <Link href="/recruitment">← Recruitment</Link>
        </Button>
        {canManage ? (
          <NewCandidateDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
          />
        ) : null}
      </PageHeader>

      {/* Confidentiality note — these are records about people outside the
          organisation, held under consent and a retention date. */}
      <div className="mb-4 flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Candidate records are personal data about people outside the
          organisation. They are visible only to recruitment permission holders,
          are held under the consent recorded against each record, and must be
          deleted once their retention date passes. Do not share them outside
          the hiring panel.
        </span>
      </div>

      {/* Server-side search via a plain GET form */}
      <form className="mb-4 flex flex-wrap gap-2" method="get">
        <Input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search name, reference, email, employer…"
          aria-label="Search candidates"
          className="max-w-sm"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
        {search ? (
          <Button asChild variant="ghost">
            <Link href="/recruitment/candidates">Clear</Link>
          </Button>
        ) : null}
      </form>

      {candidateRows.length === 0 ? (
        <EmptyState
          title={search ? "No matching candidates" : "No candidates"}
          description={
            search
              ? "No candidate in this company matches that search."
              : canManage
                ? "Record a candidate to start a pipeline, or add one directly from a vacancy."
                : "No candidates have been recorded for this company yet."
          }
        />
      ) : (
        <DataTable
          columns={[
            {
              key: "candidate",
              header: "Candidate",
              hideLabelInCard: true,
              cell: (c) => (
                <div className="font-medium">
                  {toView(c).name}
                  <span className="block font-mono text-xs font-normal text-muted-foreground">
                    {c.reference ?? "—"}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {c.do_not_hire ? (
                      <Badge variant="destructive">Do not hire</Badge>
                    ) : null}
                    {c.is_internal ? (
                      <Badge variant="secondary">Internal</Badge>
                    ) : null}
                  </span>
                </div>
              ),
            },
            {
              key: "contact",
              header: "Contact",
              hideOnMobile: true,
              cell: (c) => (
                <div className="text-muted-foreground">
                  {c.email ?? "—"}
                  <span className="block text-xs">{c.phone ?? "—"}</span>
                </div>
              ),
            },
            {
              key: "source",
              header: "Source",
              cell: (c) => (
                <span className="whitespace-nowrap">{toView(c).sourceLabel}</span>
              ),
            },
            {
              key: "role",
              header: "Current role",
              cell: (c) => (
                <div>
                  {c.current_job_title ?? "—"}
                  <span className="block text-xs text-muted-foreground">
                    {c.current_employer ?? "—"}
                  </span>
                </div>
              ),
            },
            {
              key: "experience",
              header: "Experience",
              align: "right",
              hideOnMobile: true,
              cell: (c) => (
                <span className="whitespace-nowrap tabular-nums">
                  {toView(c).experienceLabel}
                </span>
              ),
            },
            {
              key: "applications",
              header: "Applications",
              align: "right",
              cell: (c) => (
                <span className="tabular-nums">{toView(c).applications.length}</span>
              ),
            },
            {
              key: "consent",
              header: "Consent",
              hideOnMobile: true,
              cell: (c) => (
                <span className="whitespace-nowrap text-muted-foreground">
                  {toView(c).consentLabel}
                </span>
              ),
            },
            {
              key: "retention",
              header: "Retention",
              cell: (c) => (
                <span className="whitespace-nowrap text-muted-foreground">
                  {toView(c).retentionLabel}
                </span>
              ),
            },
            {
              // Row actions were the untested part of the Column API. They
              // work, with one caveat: the card layout must not label the
              // column, or every card grows a stray "Detail" heading beside
              // its button.
              key: "detail",
              header: "Detail",
              align: "right",
              hideLabelInCard: true,
              cell: (c) => (
                <CandidateDetailDialog
                  candidate={toView(c)}
                  vacancies={vacancyOptions}
                  canManage={canManage}
                />
              ),
            },
          ]}
          rows={candidateRows}
          rowKey={(c) => c.id}
          // This page loads every candidate for the company in one query and
          // has never paginated. Passing the row count as both the total and
          // the page size keeps that behaviour exactly: DataTable renders the
          // count and no pager. Worth revisiting once a company has enough
          // candidates for it to matter.
          params={{
            page: 1,
            pageSize: Math.max(candidateRows.length, 1),
            query: search ?? "",
            sort: null,
            direction: "asc",
          }}
          searchParams={params}
          pathname="/recruitment/candidates"
          total={candidateRows.length}
          caption="Candidates in this company"
        />
      )}
    </div>
  );
}
