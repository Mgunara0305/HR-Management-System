import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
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
  formatDate,
  formatDateTime,
  formatScore,
  humanise,
  plural,
  requestStatusStyle,
  salaryRangeLabel,
  vacancyStatusStyle,
} from "./format";

export const metadata: Metadata = { title: "Recruitment" };

/** Vacancies that are still being worked, newest first. */
const LIVE_VACANCY_STATUSES = ["draft", "open", "on_hold", "filled"];

export default async function RecruitmentPage() {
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
  const canApprove = ctx.permissions.has(PERMISSIONS.RECRUITMENT_APPROVE);
  const supabase = await getServerSupabase();

  const [
    { data: vacancies },
    { data: requests },
    { data: applications },
    { data: stages },
    { data: departments },
  ] = await Promise.all([
    supabase
      .from("vacancies")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", LIVE_VACANCY_STATUSES)
      .order("opened_on", { ascending: false, nullsFirst: false })
      .limit(100),
    supabase
      .from("workforce_requests")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("status", "submitted")
      .order("submitted_at", { nullsFirst: false })
      .limit(50),
    supabase
      .from("applications")
      .select(
        "id, vacancy_id, candidate_id, stage_id, status, applied_at, screening_score, reference",
      )
      .eq("company_id", activeCompany.id)
      .order("applied_at", { ascending: false })
      .limit(500),
    supabase
      .from("recruitment_stages")
      .select("id, name, stage_order, stage_kind")
      .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
      .eq("is_archived", false)
      .order("stage_order"),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id),
  ]);

  const vacancyRows = vacancies ?? [];
  const requestRows = requests ?? [];
  const applicationRows = applications ?? [];
  const stageRows = stages ?? [];
  const recentApplications = applicationRows.slice(0, 10);

  // Candidate names for the recent list only — nothing else about a candidate
  // is loaded onto the hub.
  const candidateIds = [
    ...new Set(recentApplications.map((application) => application.candidate_id)),
  ];
  const { data: candidates } = candidateIds.length
    ? await supabase
        .from("candidates")
        .select("id, first_name, surname, reference")
        .in("id", candidateIds)
    : { data: [] };

  const candidateById = new Map(
    (candidates ?? []).map((candidate) => [candidate.id, candidate]),
  );
  const stageNameById = new Map(stageRows.map((stage) => [stage.id, stage.name]));
  const departmentNameById = new Map(
    (departments ?? []).map((department) => [department.id, department.name]),
  );
  const vacancyById = new Map(vacancyRows.map((vacancy) => [vacancy.id, vacancy]));

  const applicantCounts = new Map<string, { total: number; live: number }>();
  for (const application of applicationRows) {
    const counts = applicantCounts.get(application.vacancy_id) ?? {
      total: 0,
      live: 0,
    };
    counts.total += 1;
    if (application.status === "active" || application.status === "offered") {
      counts.live += 1;
    }
    applicantCounts.set(application.vacancy_id, counts);
  }

  const openVacancies = vacancyRows.filter(
    (vacancy) => vacancy.status === "open",
  ).length;

  return (
    <div>
      <PageHeader
        title="Recruitment"
        description={`Vacancies, pipelines and headcount approval for ${activeCompany.name}.`}
      >
        <Button asChild variant="outline">
          <Link href="/recruitment/requests">Workforce requests</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/recruitment/candidates">Candidates</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant="outline">
          {openVacancies} open {openVacancies === 1 ? "vacancy" : "vacancies"}
        </Badge>
        <Badge variant="outline">
          {plural(requestRows.length, "request")} awaiting decision
        </Badge>
        <Badge variant="outline">
          {plural(applicationRows.length, "application")}
        </Badge>
      </div>

      <div className="grid gap-6">
        {/* Vacancies and their pipelines */}
        <Card>
          <CardHeader>
            <CardTitle>Vacancies</CardTitle>
            <CardDescription>
              Every vacancy still being worked, with the number of applicants in
              its pipeline. Salary ranges appear only where the vacancy has been
              marked as advertising them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {vacancyRows.length === 0 ? (
              <EmptyState
                title="No live vacancies"
                description={
                  canManage
                    ? "Open a vacancy from an approved workforce request — headcount has to be granted before a role can be advertised."
                    : "Nothing is being recruited for in this company at the moment."
                }
              >
                <Button asChild variant="outline">
                  <Link href="/recruitment/requests">Workforce requests</Link>
                </Button>
              </EmptyState>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>Title</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Posts</TableHead>
                        <TableHead className="text-right">Applicants</TableHead>
                        <TableHead className="text-right">In play</TableHead>
                        <TableHead>Salary</TableHead>
                        <TableHead>Opened</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {vacancyRows.map((vacancy) => {
                        const status = vacancyStatusStyle(vacancy.status);
                        const counts = applicantCounts.get(vacancy.id);
                        const salary = salaryRangeLabel(vacancy);
                        return (
                          <TableRow key={vacancy.id}>
                            <TableCell className="font-medium">
                              <Link
                                href={`/recruitment/vacancies/${vacancy.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {vacancy.reference ?? "—"}
                              </Link>
                            </TableCell>
                            <TableCell>{vacancy.title}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {vacancy.department_id
                                ? (departmentNameById.get(vacancy.department_id) ??
                                  "—")
                                : "—"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={status.variant}
                                className={status.className}
                              >
                                {status.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {vacancy.filled_count}/{vacancy.headcount}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {counts?.total ?? 0}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {counts?.live ?? 0}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {salary ?? "Not advertised"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(vacancy.opened_on)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/recruitment/vacancies/${vacancy.id}`}>
                                  Open
                                </Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {vacancyRows.map((vacancy) => {
                    const status = vacancyStatusStyle(vacancy.status);
                    const counts = applicantCounts.get(vacancy.id);
                    const salary = salaryRangeLabel(vacancy);
                    return (
                      <Link
                        key={vacancy.id}
                        href={`/recruitment/vacancies/${vacancy.id}`}
                        className="rounded-lg border p-3 transition-colors hover:bg-muted/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">
                            {vacancy.reference ?? vacancy.title}
                          </span>
                          <Badge
                            variant={status.variant}
                            className={status.className}
                          >
                            {status.label}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {vacancy.title} ·{" "}
                          {plural(counts?.total ?? 0, "applicant")} ·{" "}
                          {vacancy.filled_count}/{vacancy.headcount} filled
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Opened {formatDate(vacancy.opened_on)} ·{" "}
                          {salary ?? "Salary not advertised"}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Headcount awaiting a decision */}
        <Card>
          <CardHeader>
            <CardTitle>Workforce requests awaiting decision</CardTitle>
            <CardDescription>
              Headcount that has been asked for but not yet granted. A request
              can never be approved by the person who raised it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {requestRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing is waiting for a headcount decision.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {requestRows.map((request) => {
                  const status = requestStatusStyle(request.status);
                  return (
                    <li
                      key={request.id}
                      className="flex flex-wrap items-start justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-mono text-xs text-muted-foreground">
                            {request.reference ?? "—"}
                          </span>{" "}
                          <span className="font-medium">{request.job_title}</span>{" "}
                          <span className="text-muted-foreground">
                            · {plural(request.headcount, "post")} ·{" "}
                            {capitalise(humanise(request.employment_type))}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {request.department_id
                            ? `${departmentNameById.get(request.department_id) ?? "No department"} · `
                            : ""}
                          submitted {formatDateTime(request.submitted_at)} ·
                          required by {formatDate(request.required_by)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          variant={status.variant}
                          className={status.className}
                        >
                          {status.label}
                        </Badge>
                        <Button asChild variant="outline" size="xs">
                          <Link href="/recruitment/requests">
                            {canApprove ? "Review" : "View"}
                          </Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Recent applications */}
        <Card>
          <CardHeader>
            <CardTitle>Recent applications</CardTitle>
            <CardDescription>
              The ten most recent applications across every vacancy. Candidate
              records are confidential personal data.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentApplications.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No one has applied to a vacancy in this company yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Candidate</TableHead>
                      <TableHead>Vacancy</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Screening</TableHead>
                      <TableHead>Applied</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentApplications.map((application) => {
                      const candidate = candidateById.get(application.candidate_id);
                      const vacancy = vacancyById.get(application.vacancy_id);
                      const status = applicationStatusStyle(application.status);
                      return (
                        <TableRow key={application.id}>
                          <TableCell className="font-medium">
                            {candidateName(candidate)}
                            {candidate?.reference ? (
                              <span className="block font-mono text-xs text-muted-foreground">
                                {candidate.reference}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {vacancy ? (
                              <Link
                                href={`/recruitment/vacancies/${vacancy.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {vacancy.reference ?? vacancy.title}
                              </Link>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {application.stage_id
                              ? (stageNameById.get(application.stage_id) ?? "—")
                              : "Not in a stage"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={status.variant}
                              className={status.className}
                            >
                              {status.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatScore(application.screening_score)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(application.applied_at)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
