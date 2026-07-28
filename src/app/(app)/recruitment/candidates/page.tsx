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
  CANDIDATE_SOURCE_OPTIONS,
  candidateName,
  capitalise,
  formatDate,
  formatQuantity,
  humanise,
  formatScore,
  plural,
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
        <>
          <p className="mb-2 text-sm text-muted-foreground">
            {plural(candidateRows.length, "candidate")}
            {search ? " matching your search" : ""}.
          </p>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidate</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Current role</TableHead>
                  <TableHead className="text-right">Experience</TableHead>
                  <TableHead className="text-right">Applications</TableHead>
                  <TableHead>Consent</TableHead>
                  <TableHead>Retention</TableHead>
                  <TableHead className="w-20 text-right">Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {candidateRows.map((candidate) => {
                  const view = toView(candidate);
                  return (
                    <TableRow key={candidate.id}>
                      <TableCell className="font-medium">
                        {view.name}
                        <span className="block font-mono text-xs text-muted-foreground">
                          {candidate.reference ?? "—"}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {candidate.do_not_hire ? (
                            <Badge variant="destructive">Do not hire</Badge>
                          ) : null}
                          {candidate.is_internal ? (
                            <Badge variant="secondary">Internal</Badge>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {candidate.email ?? "—"}
                        <span className="block text-xs">
                          {candidate.phone ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {view.sourceLabel}
                      </TableCell>
                      <TableCell>
                        {candidate.current_job_title ?? "—"}
                        <span className="block text-xs text-muted-foreground">
                          {candidate.current_employer ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {view.experienceLabel}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {view.applications.length}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {view.consentLabel}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {view.retentionLabel}
                      </TableCell>
                      <TableCell className="text-right">
                        <CandidateDetailDialog
                          candidate={view}
                          vacancies={vacancyOptions}
                          canManage={canManage}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-3 md:hidden">
            {candidateRows.map((candidate) => {
              const view = toView(candidate);
              return (
                <div key={candidate.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{view.name}</span>
                    {candidate.do_not_hire ? (
                      <Badge variant="destructive">Do not hire</Badge>
                    ) : (
                      <Badge variant="outline">{view.sourceLabel}</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {candidate.current_job_title ?? "No current role"}
                    {candidate.current_employer
                      ? ` · ${candidate.current_employer}`
                      : ""}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {candidate.reference ?? "No reference"} ·{" "}
                    {plural(view.applications.length, "application")} ·{" "}
                    {view.retentionLabel}
                  </p>
                  <div className="mt-3">
                    <CandidateDetailDialog
                      candidate={view}
                      vacancies={vacancyOptions}
                      canManage={canManage}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
