import type { Metadata } from "next";
import Link from "next/link";
import { Lock, TriangleAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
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
  plural,
  readinessRank,
  readinessStyle,
  RESTRICTED_NOTE,
  riskStyle,
} from "./format";
import {
  CareerPathDialog,
  CriticalRoleDialog,
  RetentionAssessmentDialog,
  type Option,
} from "./succession-forms";

export const metadata: Metadata = { title: "Succession" };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default async function SuccessionPage() {
  const ctx = await requirePermission(PERMISSIONS.SUCCESSION_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Succession"
          description="Critical roles, successors, career paths, and retention assessments."
        />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.SUCCESSION_MANAGE);
  const supabase = await getServerSupabase();

  const [
    { data: roles },
    { data: careerPaths },
    { data: retention },
    { data: employees },
    { data: positions },
    { data: grades },
    { data: departments },
  ] = await Promise.all([
    supabase
      .from("critical_roles")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("criticality")
      .order("title")
      .limit(200),
    supabase
      .from("career_paths")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name")
      .limit(200),
    supabase
      .from("retention_assessments")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("assessed_on", { ascending: false })
      .limit(200),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name")
      .limit(1000),
    supabase
      .from("positions")
      .select("id, code, title")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("title"),
    supabase
      .from("job_grades")
      .select("id, code, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("code"),
    supabase
      .from("departments")
      .select("id, code, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  const roleRows = roles ?? [];
  const pathRows = careerPaths ?? [];
  const retentionRows = retention ?? [];
  const employeeRows = employees ?? [];
  const positionRows = positions ?? [];
  const gradeRows = grades ?? [];
  const departmentRows = departments ?? [];

  const roleIds = roleRows.map((role) => role.id);
  const { data: candidates } =
    roleIds.length > 0
      ? await supabase
          .from("succession_candidates")
          .select("*")
          .in("critical_role_id", roleIds)
          .order("readiness")
          .limit(1000)
      : { data: [] as never[] };
  const candidateRows = candidates ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const positionById = new Map(positionRows.map((position) => [position.id, position]));
  const departmentById = new Map(departmentRows.map((d) => [d.id, d]));

  // Soonest-ready first, so the people who could actually step in lead the list.
  const candidatesByRole = new Map<string, typeof candidateRows>();
  for (const candidate of candidateRows) {
    const list = candidatesByRole.get(candidate.critical_role_id) ?? [];
    list.push(candidate);
    candidatesByRole.set(candidate.critical_role_id, list);
  }
  for (const list of candidatesByRole.values()) {
    list.sort((a, b) => readinessRank(a.readiness) - readinessRank(b.readiness));
  }

  const activeRoles = roleRows.filter((role) => !role.is_archived);
  const shortOfCover = activeRoles.filter((role) => {
    const cover = (candidatesByRole.get(role.id) ?? []).filter((candidate) =>
      countsTowardsCover(candidate.status),
    ).length;
    return cover < role.minimum_successors;
  });
  const readyNow = candidateRows.filter(
    (candidate) => candidate.readiness === "ready_now" && countsTowardsCover(candidate.status),
  ).length;

  const employeeOptions: Option[] = employeeRows.map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
  }));
  const positionOptions: Option[] = positionRows.map((position) => ({
    id: position.id,
    label: `${position.code} — ${position.title}`,
  }));
  const gradeOptions: Option[] = gradeRows.map((grade) => ({
    id: grade.id,
    label: `${grade.code} — ${grade.name}`,
  }));
  const departmentOptions: Option[] = departmentRows.map((department) => ({
    id: department.id,
    label: `${department.code} — ${department.name}`,
  }));

  return (
    <div>
      <PageHeader
        title="Succession"
        description={`Critical roles, successors, career paths, and retention assessments for ${activeCompany.name}.`}
      >
        {canManage ? (
          <CriticalRoleDialog
            companyId={activeCompany.id}
            positions={positionOptions}
            employees={employeeOptions}
            departments={departmentOptions}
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

      <dl className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Critical roles" value={String(activeRoles.length)} />
        <Stat
          label="Short of cover"
          value={String(shortOfCover.length)}
          hint="Fewer successors than the stated minimum"
        />
        <Stat label="Ready now" value={String(readyNow)} hint="Successors across all roles" />
        <Stat
          label="Retention assessments"
          value={String(retentionRows.length)}
          hint="Recorded judgements, not scores"
        />
      </dl>

      <div className="grid gap-6">
        {/* (a) Critical roles and their cover */}
        <Card>
          <CardHeader>
            <CardTitle>Critical roles</CardTitle>
            <CardDescription>
              Each role against the minimum number of successors recorded for it.
              Withdrawn and declined nominations do not count towards cover.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {roleRows.length === 0 ? (
              <EmptyState
                title="No critical roles"
                description={
                  canManage
                    ? "Record the roles the business cannot afford to leave uncovered, with the reason and the impact if they fell vacant."
                    : "No critical roles have been recorded for this company."
                }
              />
            ) : (
              <div className="grid gap-4">
                {roleRows.map((role) => {
                  const roleCandidates = candidatesByRole.get(role.id) ?? [];
                  const cover = roleCandidates.filter((candidate) =>
                    countsTowardsCover(candidate.status),
                  ).length;
                  const short = cover < role.minimum_successors;
                  const criticality = criticalityStyle(role.criticality);
                  const vacancy = riskStyle(role.vacancy_risk);
                  return (
                    <div
                      key={role.id}
                      className={
                        short && !role.is_archived
                          ? "rounded-lg border border-destructive/40 bg-destructive/5"
                          : "rounded-lg border"
                      }
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold">
                            <Link
                              href={`/succession/${role.id}`}
                              className="underline-offset-4 hover:underline"
                            >
                              {role.title}
                            </Link>
                            <Badge
                              variant={criticality.variant}
                              className={`ml-2 ${criticality.className ?? ""}`}
                            >
                              {criticality.label}
                            </Badge>
                            {role.is_archived ? (
                              <Badge variant="outline" className="ml-2">
                                Archived
                              </Badge>
                            ) : null}
                          </h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {role.position_id
                              ? (positionById.get(role.position_id)?.title ?? "Position")
                              : "No linked position"}
                            {role.department_id
                              ? ` · ${departmentById.get(role.department_id)?.name ?? "Department"}`
                              : ""}
                            {role.employee_id
                              ? ` · held by ${employeeNameById.get(role.employee_id) ?? "an employee"}`
                              : " · vacant or holder not recorded"}
                            {role.review_due ? ` · review due ${formatDate(role.review_due)}` : ""}
                          </p>
                          {role.reason ? (
                            <p className="mt-1 text-sm text-muted-foreground">{role.reason}</p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Vacancy risk</span>
                            <Badge variant={vacancy.variant} className={vacancy.className}>
                              {vacancy.label}
                            </Badge>
                          </div>
                          <div
                            className={
                              short
                                ? "flex items-center gap-1.5 text-sm font-medium text-destructive"
                                : "text-sm"
                            }
                          >
                            {short ? (
                              <TriangleAlert className="size-4" aria-hidden />
                            ) : null}
                            <span className="tabular-nums">
                              {cover} of {role.minimum_successors} successors
                            </span>
                          </div>
                          <div className="flex gap-2">
                            {canManage ? (
                              <CriticalRoleDialog
                                companyId={activeCompany.id}
                                positions={positionOptions}
                                employees={employeeOptions}
                                departments={departmentOptions}
                                role={{
                                  id: role.id,
                                  title: role.title,
                                  position_id: role.position_id,
                                  employee_id: role.employee_id,
                                  department_id: role.department_id,
                                  criticality: role.criticality,
                                  reason: role.reason,
                                  impact_if_vacant: role.impact_if_vacant,
                                  vacancy_risk: role.vacancy_risk,
                                  minimum_successors: role.minimum_successors,
                                  review_due: role.review_due,
                                  is_archived: role.is_archived,
                                }}
                              />
                            ) : null}
                            <Button asChild variant="outline" size="xs">
                              <Link href={`/succession/${role.id}`}>Open</Link>
                            </Button>
                          </div>
                        </div>
                      </div>

                      {roleCandidates.length === 0 ? (
                        <p className="px-4 py-3 text-sm text-muted-foreground">
                          No successors named for this role.
                        </p>
                      ) : (
                        <ul className="divide-y">
                          {roleCandidates.map((candidate) => {
                            const readiness = readinessStyle(candidate.readiness);
                            const status = candidateStatusStyle(candidate.status);
                            return (
                              <li
                                key={candidate.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
                              >
                                <span className="font-medium">
                                  {employeeNameById.get(candidate.employee_id) ?? (
                                    <span className="font-normal text-muted-foreground italic">
                                      Not visible to your account
                                    </span>
                                  )}
                                </span>
                                <span className="flex items-center gap-2">
                                  <Badge
                                    variant={readiness.variant}
                                    className={readiness.className}
                                  >
                                    {readiness.label}
                                  </Badge>
                                  <Badge variant={status.variant} className={status.className}>
                                    {status.label}
                                  </Badge>
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* (b) Retention assessments */}
        <Card>
          <CardHeader>
            <CardTitle>Retention assessments</CardTitle>
            <CardDescription>
              A recorded human judgement with its reasoning. Nothing here is
              computed: there is no flight-risk score, and no figure is derived
              from tenure, pay, or performance.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <RetentionAssessmentDialog
                  companyId={activeCompany.id}
                  employees={employeeOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {retentionRows.length === 0 ? (
              <EmptyState
                title="No retention assessments"
                description={
                  canManage
                    ? "Record an assessment where you have a stated basis for it — the reasoning is what makes the level mean anything."
                    : "No retention assessments have been recorded for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Assessed</TableHead>
                      <TableHead>Risk</TableHead>
                      <TableHead>Impact</TableHead>
                      <TableHead>Reasoning</TableHead>
                      <TableHead>Actions</TableHead>
                      <TableHead>Review due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {retentionRows.map((assessment) => {
                      const risk = riskStyle(assessment.risk_level);
                      const impact = riskStyle(assessment.impact_level);
                      return (
                        <TableRow key={assessment.id}>
                          <TableCell className="font-medium">
                            {employeeNameById.get(assessment.employee_id) ?? (
                              <span className="font-normal text-muted-foreground italic">
                                Not visible to your account
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(assessment.assessed_on)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={risk.variant} className={risk.className}>
                              {risk.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={impact.variant} className={impact.className}>
                              {impact.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-96 text-sm">
                            {assessment.reasoning}
                          </TableCell>
                          <TableCell className="max-w-64 text-sm text-muted-foreground">
                            {assessment.retention_actions ?? "None recorded"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {assessment.review_due ? formatDate(assessment.review_due) : "—"}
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

        {/* (c) Career paths */}
        <Card>
          <CardHeader>
            <CardTitle>Career paths</CardTitle>
            <CardDescription>
              Recorded routes between roles and what it takes to travel them.
              These are restricted to succession holders like the rest of this
              page; employees record their own career interest against a target
              position instead.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <CareerPathDialog
                  companyId={activeCompany.id}
                  positions={positionOptions}
                  grades={gradeOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {pathRows.length === 0 ? (
              <EmptyState
                title="No career paths"
                description={
                  canManage
                    ? "Record the routes people can realistically take through the business, and what each one asks for."
                    : "No career paths have been recorded for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Path</TableHead>
                      <TableHead>From</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead className="text-right">Typical years</TableHead>
                      <TableHead>What it takes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pathRows.map((path) => (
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
                            : "Any"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {path.to_position_id
                            ? (positionById.get(path.to_position_id)?.title ?? "Position")
                            : "By grade"}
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

      {shortOfCover.length > 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {plural(shortOfCover.length, "role")} short of the stated minimum cover:{" "}
          {shortOfCover.map((role) => role.title).join(", ")}. Marking a role
          critical without naming cover for it is a statement of intent, not a
          plan.
        </p>
      ) : null}
    </div>
  );
}
