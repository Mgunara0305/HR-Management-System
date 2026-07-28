import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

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
import { Label } from "@/components/ui/label";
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
  daysUntil,
  formatDate,
  formatLevel,
  gapRowClass,
  gapStatusStyle,
  plural,
  titleise,
} from "../format";
import type { Option } from "../training-forms";
import {
  AssessSkillDialog,
  RequirementDialog,
  SkillDialog,
  type ScaleOption,
} from "./skills-forms";

export const metadata: Metadata = { title: "Skills matrix" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const selectClass =
  "border-input h-9 w-full min-w-64 rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** Row shape returned by public.analyse_skill_gaps(p_employee). */
interface GapRow {
  skill_id: string;
  skill_name: string;
  required_level: number;
  current_level: number;
  gap: number;
  is_mandatory: boolean;
  certificate_expires_on: string | null;
  status: string;
}

export default async function SkillsMatrixPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.TRAINING_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Skills matrix"
          description="The skills catalogue, what each role requires, and where an employee stands against it."
        />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.TRAINING_MANAGE);
  const supabase = await getServerSupabase();
  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;

  const [
    { data: skills },
    { data: scales },
    { data: scalePoints },
    { data: requirements },
    { data: positions },
    { data: grades },
    { data: departments },
    { data: employees },
  ] = await Promise.all([
    supabase.from("skills").select("*").or(scopeFilter).order("name").limit(500),
    supabase
      .from("rating_scales")
      .select("id, company_id, code, name")
      .or(scopeFilter)
      .eq("is_archived", false)
      .order("code"),
    supabase.from("rating_scale_points").select("scale_id, value, label").order("value"),
    supabase
      .from("role_skill_requirements")
      .select("*")
      .or(scopeFilter)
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
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name")
      .limit(1000),
  ]);

  const skillRows = skills ?? [];
  const scaleRows = scales ?? [];
  const scalePointRows = scalePoints ?? [];
  const requirementRows = requirements ?? [];
  const positionRows = positions ?? [];
  const gradeRows = grades ?? [];
  const departmentRows = departments ?? [];
  const employeeRows = employees ?? [];

  const skillById = new Map(skillRows.map((skill) => [skill.id, skill]));
  const positionById = new Map(positionRows.map((position) => [position.id, position]));
  const gradeById = new Map(gradeRows.map((grade) => [grade.id, grade]));
  const departmentById = new Map(departmentRows.map((d) => [d.id, d]));

  /** Highest point on each scale, so a level can be shown in context. */
  const scaleTopById = new Map<string, number>();
  for (const point of scalePointRows) {
    const current = scaleTopById.get(point.scale_id);
    const value = Number(point.value);
    if (current === undefined || value > current) scaleTopById.set(point.scale_id, value);
  }

  const scaleOptions: ScaleOption[] = scaleRows.map((scale) => {
    const top = scaleTopById.get(scale.id) ?? null;
    return {
      id: scale.id,
      label: `${scale.code} — ${scale.name}${top === null ? "" : ` (top ${formatLevel(top)})`}`,
      top,
    };
  });
  const scaleById = new Map(scaleOptions.map((scale) => [scale.id, scale]));

  const skillOptions: Option[] = skillRows
    .filter((skill) => !skill.is_archived)
    .map((skill) => ({
      id: skill.id,
      label: skill.code ? `${skill.code} — ${skill.name}` : skill.name,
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
  const employeeOptions: Option[] = employeeRows.map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
  }));

  // The gap view is per employee: analyse_skill_gaps compares that person's
  // current assignment against the requirements recorded for it.
  const requestedEmployee = params.employee ?? "";
  const selectedEmployeeId =
    UUID_PATTERN.test(requestedEmployee) &&
    employeeRows.some((employee) => employee.id === requestedEmployee)
      ? requestedEmployee
      : "";

  let gaps: GapRow[] = [];
  let gapError: string | null = null;
  let employeeSkillRows: {
    id: string;
    skill_id: string;
    current_level: number | null;
    years_experience: number | null;
    assessed_on: string | null;
    assessment_method: string | null;
    certificate_number: string | null;
    certified_on: string | null;
    expires_on: string | null;
  }[] = [];
  let assignmentLabel: string | null = null;

  if (selectedEmployeeId) {
    const [gapResult, skillResult, assignmentResult] = await Promise.all([
      supabase.rpc("analyse_skill_gaps", { p_employee: selectedEmployeeId }),
      supabase
        .from("employee_skills")
        .select(
          "id, skill_id, current_level, years_experience, assessed_on, assessment_method, certificate_number, certified_on, expires_on",
        )
        .eq("employee_id", selectedEmployeeId),
      supabase
        .from("employee_assignments")
        .select("position_id, job_grade_id, department_id, job_title")
        .eq("employee_id", selectedEmployeeId)
        .eq("assignment_type", "primary")
        .is("effective_to", null)
        .order("effective_from", { ascending: false })
        .limit(1),
    ]);

    if (gapResult.error) {
      gapError = gapResult.error.message;
    } else {
      gaps = (gapResult.data ?? []) as GapRow[];
    }
    employeeSkillRows = skillResult.data ?? [];

    const assignment = assignmentResult.data?.[0];
    if (assignment) {
      const parts = [
        assignment.position_id
          ? (positionById.get(assignment.position_id)?.title ?? assignment.job_title)
          : assignment.job_title,
        assignment.job_grade_id ? gradeById.get(assignment.job_grade_id)?.name : null,
        assignment.department_id ? departmentById.get(assignment.department_id)?.name : null,
      ].filter(Boolean);
      assignmentLabel = parts.length > 0 ? parts.join(" · ") : null;
    }
  }

  const employeeSkillBySkill = new Map(
    employeeSkillRows.map((record) => [record.skill_id, record]),
  );
  const selectedEmployee = employeeRows.find(
    (employee) => employee.id === selectedEmployeeId,
  );
  const selectedName = selectedEmployee ? employeeDisplayName(selectedEmployee) : "";

  // Mandatory gaps first, then the widest gap — the same order the RPC uses,
  // restated here so the table does not depend on the driver preserving it.
  const orderedGaps = [...gaps].sort((a, b) => {
    if (a.is_mandatory !== b.is_mandatory) return a.is_mandatory ? -1 : 1;
    if (a.gap !== b.gap) return Number(b.gap) - Number(a.gap);
    return a.skill_name.localeCompare(b.skill_name);
  });

  const mandatoryProblems = orderedGaps.filter(
    (gap) => gap.is_mandatory && gap.status !== "met",
  ).length;
  const expired = orderedGaps.filter((gap) => gap.status === "expired").length;

  /** Skills the employee holds that no requirement asks for. */
  const extraSkills = employeeSkillRows.filter(
    (record) => !orderedGaps.some((gap) => gap.skill_id === record.skill_id),
  );

  const scaleHintFor = (skillId: string): string | null => {
    const skill = skillById.get(skillId);
    if (!skill?.rating_scale_id) return null;
    const scale = scaleById.get(skill.rating_scale_id);
    if (!scale) return null;
    return `Recorded on ${scale.label}.`;
  };

  return (
    <div>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/training">
            <ChevronLeft className="size-4" aria-hidden />
            Training & skills
          </Link>
        </Button>
      </div>

      <PageHeader
        title="Skills matrix"
        description={`The skills catalogue, what each role requires, and where an employee stands against it — for ${activeCompany.name}.`}
      >
        {canManage ? (
          <AssessSkillDialog employees={employeeOptions} skills={skillOptions} />
        ) : null}
      </PageHeader>

      <div className="grid gap-6">
        {/* (a) Per-employee gap analysis */}
        <Card>
          <CardHeader>
            <CardTitle>Skill gaps</CardTitle>
            <CardDescription>
              The difference between what the employee&apos;s role requires and
              what has been recorded for them. Mandatory requirements come first;
              an expired certificate is shown apart from a skill never held.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              method="get"
              className="mb-4 flex flex-wrap items-end gap-3"
              aria-label="Choose an employee"
            >
              <div className="grid gap-1.5">
                <Label htmlFor="gap-employee">Employee</Label>
                <select
                  id="gap-employee"
                  name="employee"
                  defaultValue={selectedEmployeeId}
                  className={selectClass}
                >
                  <option value="">Select an employee…</option>
                  {employeeOptions.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.label}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" variant="outline">
                Show gaps
              </Button>
            </form>

            {!selectedEmployeeId ? (
              <EmptyState
                title="Choose an employee"
                description={
                  employeeOptions.length === 0
                    ? "No employee records are visible to your account, so no gap analysis can be shown."
                    : "Pick someone to compare their recorded levels against the requirements of the role they hold."
                }
              />
            ) : gapError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                The gap analysis could not be run: {gapError}
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="font-medium">{selectedName}</span>
                  {assignmentLabel ? (
                    <span className="text-muted-foreground">{assignmentLabel}</span>
                  ) : (
                    <span className="text-muted-foreground italic">
                      No current primary assignment recorded
                    </span>
                  )}
                  {orderedGaps.length > 0 ? (
                    <span className="text-muted-foreground">
                      {plural(mandatoryProblems, "mandatory gap")}
                      {expired > 0 ? ` · ${plural(expired, "expired certificate")}` : ""}
                    </span>
                  ) : null}
                </div>

                {orderedGaps.length === 0 ? (
                  <EmptyState
                    title="No requirements apply"
                    description="No skill requirement matches this employee's current position, grade, or department. Record the requirements for their role to see gaps here."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Skill</TableHead>
                          <TableHead>Requirement</TableHead>
                          <TableHead className="text-right">Required</TableHead>
                          <TableHead className="text-right">Current</TableHead>
                          <TableHead className="text-right">Gap</TableHead>
                          <TableHead>Certificate</TableHead>
                          <TableHead>Status</TableHead>
                          {canManage ? (
                            <TableHead className="w-24 text-right">Assess</TableHead>
                          ) : null}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {orderedGaps.map((gap) => {
                          const style = gapStatusStyle(gap.status);
                          const record = employeeSkillBySkill.get(gap.skill_id);
                          const days = daysUntil(gap.certificate_expires_on);
                          return (
                            <TableRow
                              key={gap.skill_id}
                              className={gapRowClass(gap.status, gap.is_mandatory)}
                            >
                              <TableCell className="font-medium">{gap.skill_name}</TableCell>
                              <TableCell>
                                {gap.is_mandatory ? (
                                  <Badge variant="secondary">Mandatory</Badge>
                                ) : (
                                  <span className="text-muted-foreground">Desirable</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatLevel(gap.required_level)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatLevel(gap.current_level)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {Number(gap.gap) > 0 ? (
                                  <span className="font-medium">{formatLevel(gap.gap)}</span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap">
                                {gap.certificate_expires_on ? (
                                  <>
                                    {formatDate(gap.certificate_expires_on)}
                                    <span
                                      className={
                                        days !== null && days < 0
                                          ? "block text-xs font-medium text-destructive"
                                          : "block text-xs text-muted-foreground"
                                      }
                                    >
                                      {days === null
                                        ? ""
                                        : days < 0
                                          ? `Lapsed ${plural(Math.abs(days), "day")} ago`
                                          : `In ${plural(days, "day")}`}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge variant={style.variant} className={style.className}>
                                  {style.label}
                                </Badge>
                              </TableCell>
                              {canManage ? (
                                <TableCell className="text-right">
                                  <AssessSkillDialog
                                    employees={employeeOptions}
                                    skills={skillOptions}
                                    compact
                                    triggerLabel="Assess"
                                    defaults={{
                                      employeeId: selectedEmployeeId,
                                      employeeName: selectedName,
                                      skillId: gap.skill_id,
                                      skillName: gap.skill_name,
                                      currentLevel: record?.current_level ?? null,
                                      yearsExperience: record?.years_experience ?? null,
                                      certificateNumber: record?.certificate_number ?? null,
                                      certifiedOn: record?.certified_on ?? null,
                                      expiresOn: record?.expires_on ?? null,
                                      scaleHint: scaleHintFor(gap.skill_id),
                                    }}
                                  />
                                </TableCell>
                              ) : null}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {extraSkills.length > 0 ? (
                  <div className="mt-4">
                    <p className="mb-2 text-sm font-medium">
                      Other recorded skills ({extraSkills.length})
                    </p>
                    <div className="overflow-x-auto rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Skill</TableHead>
                            <TableHead className="text-right">Level</TableHead>
                            <TableHead className="text-right">Years</TableHead>
                            <TableHead>Assessed</TableHead>
                            <TableHead>Certificate expires</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {extraSkills.map((record) => {
                            const skill = skillById.get(record.skill_id);
                            return (
                              <TableRow key={record.id}>
                                <TableCell className="font-medium">
                                  {skill?.name ?? "Skill"}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {formatLevel(record.current_level)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {formatLevel(record.years_experience)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-muted-foreground">
                                  {formatDate(record.assessed_on)}
                                  {record.assessment_method
                                    ? ` · ${titleise(record.assessment_method)}`
                                    : ""}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-muted-foreground">
                                  {record.expires_on ? formatDate(record.expires_on) : "—"}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        {/* (b) Role requirements */}
        <Card>
          <CardHeader>
            <CardTitle>Role skill requirements</CardTitle>
            <CardDescription>
              What each position, grade, or department requires. These are the
              recorded facts a gap is measured against.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <RequirementDialog
                  companyId={activeCompany.id}
                  skills={skillOptions}
                  positions={positionOptions}
                  grades={gradeOptions}
                  departments={departmentOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {requirementRows.length === 0 ? (
              <EmptyState
                title="No requirements recorded"
                description={
                  canManage
                    ? "Until a role has recorded requirements, no gap can be computed for anyone holding it."
                    : "No skill requirements have been recorded for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Skill</TableHead>
                      <TableHead>Applies to</TableHead>
                      <TableHead className="text-right">Required level</TableHead>
                      <TableHead>Mandatory</TableHead>
                      {canManage ? <TableHead className="w-20 text-right">Edit</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {requirementRows.map((requirement) => {
                      const skill = skillById.get(requirement.skill_id);
                      const applies = [
                        requirement.position_id
                          ? `Position: ${positionById.get(requirement.position_id)?.title ?? "—"}`
                          : null,
                        requirement.grade_id
                          ? `Grade: ${gradeById.get(requirement.grade_id)?.name ?? "—"}`
                          : null,
                        requirement.department_id
                          ? `Department: ${departmentById.get(requirement.department_id)?.name ?? "—"}`
                          : null,
                      ].filter(Boolean);
                      return (
                        <TableRow key={requirement.id}>
                          <TableCell className="font-medium">
                            {skill?.name ?? "Skill not visible"}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {applies.length > 0 ? (
                              applies.join(" · ")
                            ) : (
                              <span className="text-destructive">
                                Attached to nothing — applies to nobody
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatLevel(requirement.required_level)}
                          </TableCell>
                          <TableCell>
                            {requirement.is_mandatory ? (
                              <Badge variant="secondary">Mandatory</Badge>
                            ) : (
                              <span className="text-muted-foreground">Desirable</span>
                            )}
                          </TableCell>
                          {canManage ? (
                            <TableCell className="text-right">
                              <RequirementDialog
                                companyId={activeCompany.id}
                                skills={skillOptions}
                                positions={positionOptions}
                                grades={gradeOptions}
                                departments={departmentOptions}
                                requirement={{
                                  id: requirement.id,
                                  skill_id: requirement.skill_id,
                                  position_id: requirement.position_id,
                                  grade_id: requirement.grade_id,
                                  department_id: requirement.department_id,
                                  required_level: requirement.required_level,
                                  is_mandatory: requirement.is_mandatory,
                                }}
                              />
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* (c) Catalogue */}
        <Card>
          <CardHeader>
            <CardTitle>Skills catalogue</CardTitle>
            <CardDescription>
              One catalogue for the whole system — the employee talent tab and
              the training module read these same rows. A skill with no company
              belongs to the group.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <SkillDialog
                  companyId={activeCompany.id}
                  companyName={activeCompany.name}
                  scales={scaleOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {skillRows.length === 0 ? (
              <EmptyState
                title="No skills"
                description={
                  canManage
                    ? "Add the skills this business needs to track before recording requirements or assessments."
                    : "No skills are visible to your account."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Rating scale</TableHead>
                      <TableHead>Certificate</TableHead>
                      <TableHead>Scope</TableHead>
                      {canManage ? <TableHead className="w-20 text-right">Edit</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {skillRows.map((skill) => (
                      <TableRow key={skill.id}>
                        <TableCell className="font-mono text-xs">{skill.code ?? "—"}</TableCell>
                        <TableCell className="font-medium">
                          {skill.name}
                          {skill.is_archived ? (
                            <Badge variant="outline" className="ml-2">
                              Archived
                            </Badge>
                          ) : null}
                          {skill.description ? (
                            <span className="block text-xs text-muted-foreground">
                              {skill.description}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {skill.category ? titleise(skill.category) : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {skill.rating_scale_id
                            ? (scaleById.get(skill.rating_scale_id)?.label ?? "Scale not visible")
                            : "Plain number"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {skill.is_certifiable
                            ? skill.expires_after_months
                              ? `Valid ${skill.expires_after_months} months`
                              : "No expiry"
                            : "None"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {skill.company_id ? activeCompany.name : "Group"}
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <SkillDialog
                              companyId={activeCompany.id}
                              companyName={activeCompany.name}
                              scales={scaleOptions}
                              skill={{
                                id: skill.id,
                                code: skill.code,
                                name: skill.name,
                                description: skill.description,
                                category: skill.category,
                                rating_scale_id: skill.rating_scale_id,
                                is_certifiable: skill.is_certifiable,
                                expires_after_months: skill.expires_after_months,
                                is_archived: skill.is_archived,
                              }}
                            />
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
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
