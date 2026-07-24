import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  ArchiveCostCentreButton,
  ArchiveDepartmentButton,
  ArchiveDivisionButton,
  ArchiveTeamButton,
  CreateCostCentreDialog,
  CreateDepartmentDialog,
  CreateDivisionDialog,
  CreateTeamDialog,
  EditCostCentreDialog,
  EditDepartmentDialog,
  EditDivisionDialog,
  EditTeamDialog,
  type SelectOption,
} from "./department-forms";

export const metadata: Metadata = { title: "Departments" };

function StatusBadge({ archived }: { archived: boolean }) {
  return archived ? (
    <Badge variant="secondary">Archived</Badge>
  ) : (
    <Badge>Active</Badge>
  );
}

/** Keep the current (possibly archived) value selectable when editing. */
function withCurrent(
  options: SelectOption[],
  currentId: string | null,
  names: Map<string, string>,
): SelectOption[] {
  if (!currentId || options.some((o) => o.id === currentId)) return options;
  return [
    ...options,
    { id: currentId, name: `${names.get(currentId) ?? "Unknown"} (archived)` },
  ];
}

export default async function DepartmentsPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Departments"
          description="Departments, divisions, teams, and cost centres."
        />
        <EmptyState
          title="No active company"
          description={
            canManage
              ? "Create or select a company first — the department structure belongs to a company."
              : "No company is visible to your account. Contact your administrator."
          }
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [
    { data: departments },
    { data: divisions },
    { data: teams },
    { data: costCentres },
    { data: branches },
  ] = await Promise.all([
    supabase
      .from("departments")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("divisions")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("teams")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("cost_centres")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("branches")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
  ]);

  const departmentList = departments ?? [];
  const divisionList = divisions ?? [];
  const teamList = teams ?? [];
  const costCentreList = costCentres ?? [];
  const branchList = branches ?? [];

  const branchNames = new Map(branchList.map((b) => [b.id, b.name]));
  const divisionNames = new Map(divisionList.map((d) => [d.id, d.name]));
  const departmentNames = new Map(departmentList.map((d) => [d.id, d.name]));

  const branchOptions: SelectOption[] = branchList
    .filter((b) => !b.is_archived)
    .map((b) => ({ id: b.id, name: b.name }));
  const divisionOptions: SelectOption[] = divisionList
    .filter((d) => !d.is_archived)
    .map((d) => ({ id: d.id, name: d.name }));
  const departmentOptions: SelectOption[] = departmentList
    .filter((d) => !d.is_archived)
    .map((d) => ({ id: d.id, name: d.name }));

  return (
    <div>
      <PageHeader
        title="Departments"
        description={`Departments, divisions, teams, and cost centres of ${activeCompany.name}.`}
      />

      <Tabs defaultValue="departments">
        <TabsList>
          <TabsTrigger value="departments">Departments</TabsTrigger>
          <TabsTrigger value="divisions">Divisions</TabsTrigger>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="cost-centres">Cost centres</TabsTrigger>
        </TabsList>

        <TabsContent value="departments" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Departments</CardTitle>
              <CardDescription>
                Functional units, optionally placed under a branch, division,
                or parent department.
              </CardDescription>
              {canManage ? (
                <CardAction>
                  <CreateDepartmentDialog
                    companyId={activeCompany.id}
                    branchOptions={branchOptions}
                    divisionOptions={divisionOptions}
                    parentOptions={departmentOptions}
                  />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              {departmentList.length === 0 ? (
                <EmptyState
                  title="No departments yet"
                  description={
                    canManage
                      ? "Add the first department of this company."
                      : "No departments have been set up for this company."
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Branch</TableHead>
                        <TableHead>Division</TableHead>
                        <TableHead>Parent</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage ? (
                          <TableHead className="w-24 text-right">
                            Actions
                          </TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {departmentList.map((department) => (
                        <TableRow key={department.id}>
                          <TableCell className="font-mono text-xs">
                            {department.code}
                          </TableCell>
                          <TableCell className="font-medium">
                            {department.name}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {department.branch_id
                              ? branchNames.get(department.branch_id) ?? "—"
                              : "—"}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {department.division_id
                              ? divisionNames.get(department.division_id) ?? "—"
                              : "—"}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {department.parent_department_id
                              ? departmentNames.get(
                                  department.parent_department_id,
                                ) ?? "—"
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <StatusBadge archived={department.is_archived} />
                          </TableCell>
                          {canManage ? (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <EditDepartmentDialog
                                  department={department}
                                  branchOptions={withCurrent(
                                    branchOptions,
                                    department.branch_id,
                                    branchNames,
                                  )}
                                  divisionOptions={withCurrent(
                                    divisionOptions,
                                    department.division_id,
                                    divisionNames,
                                  )}
                                  parentOptions={withCurrent(
                                    departmentOptions,
                                    department.parent_department_id,
                                    departmentNames,
                                  )}
                                />
                                <ArchiveDepartmentButton
                                  department={department}
                                />
                              </div>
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
        </TabsContent>

        <TabsContent value="divisions" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Divisions</CardTitle>
              <CardDescription>
                Top-level groupings that departments can be placed under.
              </CardDescription>
              {canManage ? (
                <CardAction>
                  <CreateDivisionDialog companyId={activeCompany.id} />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              {divisionList.length === 0 ? (
                <EmptyState
                  title="No divisions yet"
                  description={
                    canManage
                      ? "Add the first division of this company."
                      : "No divisions have been set up for this company."
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage ? (
                          <TableHead className="w-24 text-right">
                            Actions
                          </TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {divisionList.map((division) => (
                        <TableRow key={division.id}>
                          <TableCell className="font-mono text-xs">
                            {division.code}
                          </TableCell>
                          <TableCell className="font-medium">
                            {division.name}
                          </TableCell>
                          <TableCell>
                            <StatusBadge archived={division.is_archived} />
                          </TableCell>
                          {canManage ? (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <EditDivisionDialog division={division} />
                                <ArchiveDivisionButton division={division} />
                              </div>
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
        </TabsContent>

        <TabsContent value="teams" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Teams</CardTitle>
              <CardDescription>
                Working teams inside the company&apos;s departments.
              </CardDescription>
              {canManage ? (
                <CardAction>
                  <CreateTeamDialog
                    companyId={activeCompany.id}
                    departmentOptions={departmentOptions}
                  />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              {teamList.length === 0 ? (
                <EmptyState
                  title="No teams yet"
                  description={
                    canManage
                      ? departmentOptions.length === 0
                        ? "Create a department first — every team belongs to a department."
                        : "Add the first team of this company."
                      : "No teams have been set up for this company."
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage ? (
                          <TableHead className="w-24 text-right">
                            Actions
                          </TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {teamList.map((team) => (
                        <TableRow key={team.id}>
                          <TableCell className="font-mono text-xs">
                            {team.code}
                          </TableCell>
                          <TableCell className="font-medium">
                            {team.name}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {departmentNames.get(team.department_id) ?? "—"}
                          </TableCell>
                          <TableCell>
                            <StatusBadge archived={team.is_archived} />
                          </TableCell>
                          {canManage ? (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <EditTeamDialog
                                  team={team}
                                  departmentOptions={withCurrent(
                                    departmentOptions,
                                    team.department_id,
                                    departmentNames,
                                  )}
                                />
                                <ArchiveTeamButton team={team} />
                              </div>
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
        </TabsContent>

        <TabsContent value="cost-centres" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Cost centres</CardTitle>
              <CardDescription>
                Cost allocation buckets used by payroll and reporting.
              </CardDescription>
              {canManage ? (
                <CardAction>
                  <CreateCostCentreDialog companyId={activeCompany.id} />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              {costCentreList.length === 0 ? (
                <EmptyState
                  title="No cost centres yet"
                  description={
                    canManage
                      ? "Add the first cost centre of this company."
                      : "No cost centres have been set up for this company."
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage ? (
                          <TableHead className="w-24 text-right">
                            Actions
                          </TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {costCentreList.map((costCentre) => (
                        <TableRow key={costCentre.id}>
                          <TableCell className="font-mono text-xs">
                            {costCentre.code}
                          </TableCell>
                          <TableCell className="font-medium">
                            {costCentre.name}
                          </TableCell>
                          <TableCell>
                            <StatusBadge archived={costCentre.is_archived} />
                          </TableCell>
                          {canManage ? (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <EditCostCentreDialog costCentre={costCentre} />
                                <ArchiveCostCentreButton
                                  costCentre={costCentre}
                                />
                              </div>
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
        </TabsContent>
      </Tabs>
    </div>
  );
}
