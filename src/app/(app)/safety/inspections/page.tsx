import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { AppError } from "@/lib/errors";
import { getActiveCompany } from "@/lib/company-context";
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
  actionStatusStyle,
  controlLevelStyle,
  daysUntil,
  formatDate,
  inspectionStatusStyle,
  plural,
  riskRatingRank,
  riskRatingStyle,
  titleise,
} from "../format";
import {
  AddFindingDialog,
  CorrectiveActionDialog,
  RecordInspectionDialog,
  ScheduleInspectionDialog,
  type Option,
} from "../safety-forms";

export const metadata: Metadata = { title: "Safety inspections" };

const DESCRIPTION =
  "What was looked at, what was found, and what is being done about each finding. A finding with no action is a hazard somebody has written down and left alone.";

export default async function InspectionsPage() {
  // `safety.inspect` is held by supervisors and line managers, who do the
  // inspecting but hold no `safety.read`. Requiring only `safety.read` here
  // would shut out the people the permission exists for, and the database
  // already lets anyone in company scope read an inspection.
  const ctx = await getAccessContext();
  if (
    !ctx.permissions.has(PERMISSIONS.SAFETY_READ) &&
    !ctx.permissions.has(PERMISSIONS.SAFETY_INSPECT)
  ) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to view safety inspections.",
    );
  }
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Safety inspections" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();

  const [
    { data: canInspectRaw },
    { data: canInvestigateRaw },
    { data: ownEmployeeId },
  ] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.SAFETY_INSPECT,
      target_company: activeCompany.id,
    }),
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.SAFETY_INVESTIGATE,
      target_company: activeCompany.id,
    }),
    supabase.rpc("current_employee_id"),
  ]);
  const canInspect = canInspectRaw === true;
  const canInvestigate = canInvestigateRaw === true;
  const canRecord = canInspect || canInvestigate;
  const viewerEmployeeId = (ownEmployeeId as string | null) ?? null;

  const [{ data: inspections }, { data: employees }, { data: branches }, { data: departments }] =
    await Promise.all([
      supabase
        .from("hse_inspections")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("scheduled_for", { ascending: false, nullsFirst: false })
        .limit(200),
      supabase
        .from("employees")
        .select("id, employee_number, first_name, surname, preferred_name, record_status")
        .eq("company_id", activeCompany.id)
        .limit(2000),
      supabase
        .from("branches")
        .select("id, name, code")
        .eq("company_id", activeCompany.id)
        .eq("is_archived", false)
        .order("name"),
      supabase
        .from("departments")
        .select("id, name, code")
        .eq("company_id", activeCompany.id)
        .eq("is_archived", false)
        .order("name"),
    ]);

  const inspectionRows = inspections ?? [];
  const employeeRows = employees ?? [];
  const inspectionIds = inspectionRows.map((inspection) => inspection.id);

  const [{ data: findings }, { data: actions }] = await Promise.all([
    inspectionIds.length > 0
      ? supabase
          .from("hse_inspection_findings")
          .select("*")
          .in("inspection_id", inspectionIds)
          .order("created_at")
      : Promise.resolve({ data: [] }),
    inspectionIds.length > 0
      ? supabase.from("hse_actions").select("*").in("inspection_id", inspectionIds)
      : Promise.resolve({ data: [] }),
  ]);

  const findingRows = findings ?? [];
  const actionRows = actions ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const employeeOptions: Option[] = employeeRows
    .filter((employee) => employee.record_status === "active")
    .map((employee) => ({
      id: employee.id,
      label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
    }));
  const branchOptions: Option[] = (branches ?? []).map((branch) => ({
    id: branch.id,
    label: `${branch.code} — ${branch.name}`,
  }));
  const departmentOptions: Option[] = (departments ?? []).map((department) => ({
    id: department.id,
    label: `${department.code} — ${department.name}`,
  }));

  const actionById = new Map(actionRows.map((action) => [action.id, action]));
  const findingsByInspection = new Map<string, typeof findingRows>();
  for (const finding of findingRows) {
    const list = findingsByInspection.get(finding.inspection_id) ?? [];
    list.push(finding);
    findingsByInspection.set(finding.inspection_id, list);
  }

  return (
    <div>
      <PageHeader
        title="Safety inspections"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        <Button asChild variant="outline" size="sm">
          <Link href="/safety">Back to safety</Link>
        </Button>
        {canRecord ? (
          <ScheduleInspectionDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
            branches={branchOptions}
            departments={departmentOptions}
          />
        ) : null}
      </PageHeader>

      {inspectionRows.length === 0 ? (
        <EmptyState
          title="No inspections"
          description={
            canRecord
              ? "Schedule the first inspection. Findings and their corrective actions are recorded against it afterwards."
              : "No inspection has been recorded for this company."
          }
        />
      ) : (
        <div className="grid gap-6">
          {inspectionRows.map((inspection) => {
            const status = inspectionStatusStyle(inspection.status);
            const rows = [...(findingsByInspection.get(inspection.id) ?? [])].sort(
              (a, b) => riskRatingRank(a.risk_rating) - riskRatingRank(b.risk_rating),
            );
            const unactioned = rows.filter((finding) => finding.action_id === null);
            const days = daysUntil(inspection.scheduled_for);
            const late =
              inspection.status !== "completed" &&
              inspection.status !== "cancelled" &&
              days !== null &&
              days < 0;
            const reference = inspection.reference ?? "Inspection";
            return (
              <Card key={inspection.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm">{reference}</span>
                    {titleise(inspection.inspection_type)}
                    <Badge variant={status.variant} className={status.className}>
                      {status.label}
                    </Badge>
                    {late ? (
                      <Badge variant="destructive">
                        {plural(Math.abs(days ?? 0), "day")} past its date
                      </Badge>
                    ) : null}
                  </CardTitle>
                  <CardDescription>
                    {inspection.area ?? "No area recorded"} · scheduled{" "}
                    {formatDate(inspection.scheduled_for)}
                    {inspection.carried_out_on
                      ? ` · carried out ${formatDate(inspection.carried_out_on)}`
                      : " · not yet carried out"}
                    {inspection.score !== null
                      ? ` · scored ${inspection.score}${
                          inspection.max_score !== null ? ` of ${inspection.max_score}` : ""
                        }`
                      : ""}
                    {inspection.next_due_on
                      ? ` · next due ${formatDate(inspection.next_due_on)}`
                      : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      Inspector:{" "}
                      {inspection.inspector_employee_id
                        ? (employeeNameById.get(inspection.inspector_employee_id) ??
                          "Not visible to your account")
                        : (inspection.external_inspector ?? "Not assigned")}
                    </span>
                    {canRecord ? (
                      <div className="ml-auto flex flex-wrap gap-2">
                        <RecordInspectionDialog
                          inspection={{
                            id: inspection.id,
                            reference,
                            inspector_employee_id: inspection.inspector_employee_id,
                            external_inspector: inspection.external_inspector,
                            score: inspection.score,
                            max_score: inspection.max_score,
                            summary: inspection.summary,
                            next_due_on: inspection.next_due_on,
                            carried_out_on: inspection.carried_out_on,
                          }}
                          employees={employeeOptions}
                        />
                        <AddFindingDialog
                          inspectionId={inspection.id}
                          inspectionLabel={reference}
                        />
                      </div>
                    ) : null}
                  </div>

                  {inspection.summary ? (
                    <p className="text-sm">{inspection.summary}</p>
                  ) : null}

                  {rows.length === 0 ? (
                    <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
                      No findings recorded against this inspection.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Finding</TableHead>
                            <TableHead>Risk</TableHead>
                            <TableHead>Location</TableHead>
                            <TableHead>Corrective action</TableHead>
                            {canRecord ? (
                              <TableHead className="text-right">Raise</TableHead>
                            ) : null}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((finding) => {
                            const risk = riskRatingStyle(finding.risk_rating);
                            const linked = finding.action_id
                              ? actionById.get(finding.action_id)
                              : undefined;
                            return (
                              <TableRow
                                key={finding.id}
                                className={
                                  finding.risk_rating === "critical" ||
                                  finding.risk_rating === "high"
                                    ? finding.action_id === null
                                      ? "bg-destructive/10"
                                      : undefined
                                    : undefined
                                }
                              >
                                <TableCell className="max-w-sm font-medium">
                                  {finding.finding}
                                </TableCell>
                                <TableCell>
                                  <Badge variant={risk.variant} className={risk.className}>
                                    {risk.label}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  {finding.location ?? "—"}
                                </TableCell>
                                <TableCell className="max-w-sm">
                                  {linked ? (
                                    <>
                                      <span className="text-sm">{linked.action}</span>
                                      <span className="mt-1 flex flex-wrap gap-1">
                                        <Badge
                                          variant={
                                            controlLevelStyle(linked.control_level).variant
                                          }
                                          className={
                                            controlLevelStyle(linked.control_level).className
                                          }
                                        >
                                          {controlLevelStyle(linked.control_level).label}
                                        </Badge>
                                        <Badge
                                          variant={actionStatusStyle(linked.status).variant}
                                          className={
                                            actionStatusStyle(linked.status).className
                                          }
                                        >
                                          {actionStatusStyle(linked.status).label}
                                        </Badge>
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-sm text-muted-foreground italic">
                                      Nothing raised yet
                                    </span>
                                  )}
                                </TableCell>
                                {canRecord ? (
                                  <TableCell className="text-right">
                                    {finding.action_id === null ? (
                                      <CorrectiveActionDialog
                                        companyId={activeCompany.id}
                                        inspectionId={inspection.id}
                                        findingId={finding.id}
                                        employees={employeeOptions}
                                        ownEmployeeId={viewerEmployeeId}
                                        restrictOwnerToSelf={!canInvestigate}
                                        triggerLabel="Raise action"
                                        triggerSize="xs"
                                      />
                                    ) : null}
                                  </TableCell>
                                ) : null}
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}

                  {unactioned.length > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {plural(unactioned.length, "finding")} with nothing raised against
                      it yet.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
