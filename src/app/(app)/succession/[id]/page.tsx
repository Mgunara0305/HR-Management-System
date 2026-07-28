import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock, TriangleAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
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
  candidateStatusStyle,
  countsTowardsCover,
  criticalityStyle,
  formatDate,
  formatDateTime,
  plural,
  readinessRank,
  readinessStyle,
  RESTRICTED_NOTE,
  riskStyle,
} from "../format";
import type { Option } from "../succession-forms";
import {
  EditCandidateDialog,
  NominateSuccessorDialog,
  WithdrawCandidateDialog,
} from "./candidate-actions";

export const metadata: Metadata = { title: "Critical role" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export default async function CriticalRolePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.SUCCESSION_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: role } = await supabase
    .from("critical_roles")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides roles outside the caller's succession scope; treat them as missing.
  if (!role) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.SUCCESSION_MANAGE);

  const [
    { data: candidates },
    { data: employees },
    { data: positions },
    { data: grades },
    { data: careerPaths },
    { data: reviews },
  ] = await Promise.all([
    supabase
      .from("succession_candidates")
      .select("*")
      .eq("critical_role_id", role.id)
      .order("readiness")
      .order("nominated_at"),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", role.company_id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name")
      .limit(1000),
    supabase
      .from("positions")
      .select("id, code, title, job_grade_id")
      .eq("company_id", role.company_id)
      .order("title"),
    supabase
      .from("job_grades")
      .select("id, code, name")
      .eq("company_id", role.company_id)
      .order("code"),
    supabase
      .from("career_paths")
      .select("*")
      .eq("company_id", role.company_id)
      .eq("is_archived", false)
      .order("name")
      .limit(200),
    supabase
      .from("performance_reviews")
      .select("id, employee_id, status, final_rating_label, finalised_at, created_at")
      .eq("company_id", role.company_id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  // Soonest-ready first; anyone no longer counting towards cover sinks below.
  const candidateRows = [...(candidates ?? [])].sort((a, b) => {
    const aCounts = countsTowardsCover(a.status);
    const bCounts = countsTowardsCover(b.status);
    if (aCounts !== bCounts) return aCounts ? -1 : 1;
    return readinessRank(a.readiness) - readinessRank(b.readiness);
  });
  const employeeRows = employees ?? [];
  const positionRows = positions ?? [];
  const gradeRows = grades ?? [];
  const pathRows = careerPaths ?? [];
  const reviewRows = reviews ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const positionById = new Map(positionRows.map((position) => [position.id, position]));
  const gradeById = new Map(gradeRows.map((grade) => [grade.id, grade]));

  const rolePosition = role.position_id ? positionById.get(role.position_id) : undefined;
  const roleGradeId = rolePosition?.job_grade_id ?? null;

  // "Into this role" means the path's destination is this role's position, or
  // its grade where the path is expressed by grade rather than by position.
  const pathsIntoRole = pathRows.filter(
    (path) =>
      (role.position_id !== null && path.to_position_id === role.position_id) ||
      (roleGradeId !== null && path.to_grade_id === roleGradeId),
  );

  const cover = candidateRows.filter((candidate) =>
    countsTowardsCover(candidate.status),
  ).length;
  const short = cover < role.minimum_successors;

  const nominatedIds = new Set(candidateRows.map((candidate) => candidate.employee_id));
  const nominatableEmployees: Option[] = employeeRows
    .filter((employee) => !nominatedIds.has(employee.id))
    .map((employee) => ({
      id: employee.id,
      label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
    }));

  const reviewOptions: Option[] = reviewRows.map((review) => ({
    id: review.id,
    label: `${employeeNameById.get(review.employee_id) ?? "Employee"} · ${
      review.final_rating_label ?? review.status
    } · ${formatDate(review.finalised_at ?? review.created_at)}`,
  }));

  const criticality = criticalityStyle(role.criticality);
  const vacancy = riskStyle(role.vacancy_risk);

  return (
    <div>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/succession">
            <ChevronLeft className="size-4" aria-hidden />
            Succession
          </Link>
        </Button>
      </div>

      <PageHeader
        title={role.title}
        description={
          rolePosition
            ? `${rolePosition.code} — ${rolePosition.title}`
            : "No linked position on the establishment"
        }
      >
        {canManage && !role.is_archived ? (
          <NominateSuccessorDialog
            criticalRoleId={role.id}
            roleTitle={role.title}
            employees={nominatableEmployees}
            reviews={reviewOptions}
          />
        ) : null}
      </PageHeader>

      <div
        role="note"
        className="mb-6 flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm"
      >
        <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        <p>{RESTRICTED_NOTE}</p>
      </div>

      {short ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div>
            <p className="font-medium">
              Short of cover: {cover} of {role.minimum_successors} successors
            </p>
            <p className="mt-0.5">
              {role.impact_if_vacant
                ? role.impact_if_vacant
                : "No impact has been recorded for this role falling vacant."}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>The role</CardTitle>
            <CardDescription>
              {role.reason ?? "No reason has been recorded for treating this role as critical."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Fact
                label="Criticality"
                value={
                  <Badge variant={criticality.variant} className={criticality.className}>
                    {criticality.label}
                  </Badge>
                }
              />
              <Fact
                label="Vacancy risk"
                value={
                  <Badge variant={vacancy.variant} className={vacancy.className}>
                    {vacancy.label}
                  </Badge>
                }
              />
              <Fact
                label="Cover"
                value={
                  <span className={short ? "font-medium text-destructive" : ""}>
                    {cover} of {role.minimum_successors} successors
                  </span>
                }
              />
              <Fact
                label="Review due"
                value={role.review_due ? formatDate(role.review_due) : "Not set"}
              />
              <Fact
                label="Current holder"
                value={
                  role.employee_id
                    ? (employeeNameById.get(role.employee_id) ?? "Not visible to your account")
                    : "Vacant or not recorded"
                }
              />
              <Fact
                label="Grade"
                value={roleGradeId ? (gradeById.get(roleGradeId)?.name ?? "—") : "—"}
              />
              <Fact
                label="Status"
                value={role.is_archived ? "Archived" : "Active"}
              />
              <Fact label="Recorded" value={formatDateTime(role.created_at)} />
            </dl>

            {role.impact_if_vacant ? (
              <div className="mt-4 rounded-md border bg-muted/30 px-4 py-3 text-sm">
                <p className="font-medium">If this role fell vacant</p>
                <p className="mt-1 text-muted-foreground">{role.impact_if_vacant}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Successors */}
        <Card>
          <CardHeader>
            <CardTitle>Successors</CardTitle>
            <CardDescription>
              Everyone named for this role, with the reasoning behind each
              nomination. Withdrawn and declined names stay on the record but do
              not count towards cover.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {candidateRows.length === 0 ? (
              <EmptyState
                title="No successors named"
                description={
                  canManage
                    ? "Name the people who could take this role, with what they bring and what still has to be developed."
                    : "No successors have been named for this role."
                }
              />
            ) : (
              <div className="grid gap-4">
                {candidateRows.map((candidate) => {
                  const readiness = readinessStyle(candidate.readiness);
                  const status = candidateStatusStyle(candidate.status);
                  const name =
                    employeeNameById.get(candidate.employee_id) ?? "Not visible to your account";
                  const counts = countsTowardsCover(candidate.status);
                  return (
                    <div
                      key={candidate.id}
                      className={counts ? "rounded-lg border" : "rounded-lg border bg-muted/30"}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold">{name}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Nominated {formatDateTime(candidate.nominated_at)}
                            {candidate.last_reviewed_on
                              ? ` · last reviewed ${formatDate(candidate.last_reviewed_on)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge variant={readiness.variant} className={readiness.className}>
                            {readiness.label}
                          </Badge>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {canManage ? (
                            <>
                              <EditCandidateDialog
                                candidate={{
                                  id: candidate.id,
                                  employeeName: name,
                                  readiness: candidate.readiness,
                                  readiness_note: candidate.readiness_note,
                                  strengths: candidate.strengths,
                                  development_needs: candidate.development_needs,
                                  supporting_review_id: candidate.supporting_review_id,
                                  last_reviewed_on: candidate.last_reviewed_on,
                                  status: candidate.status,
                                }}
                                reviews={reviewOptions}
                              />
                              {candidate.status !== "withdrawn" ? (
                                <WithdrawCandidateDialog
                                  candidateId={candidate.id}
                                  employeeName={name}
                                />
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </div>
                      <dl className="grid gap-4 px-4 py-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-muted-foreground uppercase">Strengths</dt>
                          <dd className="mt-0.5">
                            {candidate.strengths ?? (
                              <span className="text-muted-foreground italic">Not recorded</span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground uppercase">
                            Development needs
                          </dt>
                          <dd className="mt-0.5">
                            {candidate.development_needs ?? (
                              <span className="text-muted-foreground italic">Not recorded</span>
                            )}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-muted-foreground uppercase">
                            Why this readiness
                          </dt>
                          <dd className="mt-0.5">
                            {candidate.readiness_note ?? (
                              <span className="text-muted-foreground italic">
                                No reasoning recorded for the readiness level
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Career paths into the role */}
        <Card>
          <CardHeader>
            <CardTitle>Career paths into this role</CardTitle>
            <CardDescription>
              Recorded routes that end at this role, and what each one asks for.
              Career paths are restricted to succession holders like everything
              else here; what an employee sees is the interest they recorded
              themselves.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {pathsIntoRole.length === 0 ? (
              <EmptyState
                title="No published route in"
                description={
                  role.position_id === null
                    ? "This critical role is not linked to a position, so no career path can point at it. Link a position to connect the two."
                    : "No career path ends at this role. Without one, the only way in is an internal or external appointment nobody has been told how to prepare for."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Path</TableHead>
                      <TableHead>From</TableHead>
                      <TableHead className="text-right">Typical years</TableHead>
                      <TableHead>What it takes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pathsIntoRole.map((path) => (
                      <TableRow key={path.id}>
                        <TableCell className="font-medium">
                          {path.name}
                          {path.description ? (
                            <span className="block text-xs text-muted-foreground">
                              {path.description}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {path.from_position_id
                            ? (positionById.get(path.from_position_id)?.title ?? "Position")
                            : path.from_grade_id
                              ? (gradeById.get(path.from_grade_id)?.name ?? "Grade")
                              : "Any"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {path.typical_years === null ? "—" : String(path.typical_years)}
                        </TableCell>
                        <TableCell className="max-w-96 text-sm text-muted-foreground">
                          {path.requirements ?? "Not recorded"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        {plural(candidateRows.length, "nomination")} recorded, of which {cover}{" "}
        count towards cover.
      </p>
    </div>
  );
}
