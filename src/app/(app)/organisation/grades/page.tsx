import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import type { JobGradeRow } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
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
  ArchiveJobFamilyButton,
  ArchiveJobGradeButton,
  CreateJobFamilyDialog,
  CreateJobGradeDialog,
  EditJobFamilyDialog,
  EditJobGradeDialog,
} from "./grade-forms";

export const metadata: Metadata = { title: "Job grades & families" };

const money = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function salaryBand(grade: JobGradeRow): string {
  const { min_salary: min, max_salary: max, currency_code: ccy } = grade;
  if (min !== null && max !== null) {
    return `${ccy} ${money.format(min)} – ${money.format(max)}`;
  }
  if (min !== null) return `${ccy} ${money.format(min)}+`;
  if (max !== null) return `Up to ${ccy} ${money.format(max)}`;
  return "—";
}

export default async function GradesPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Job grades & families"
          description="Grade structure and job family groupings for the active company."
        />
        <EmptyState
          title="No company available"
          description="Create a company under Organisation → Companies before configuring grades."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [{ data: grades }, { data: families }] = await Promise.all([
    supabase
      .from("job_grades")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("level_rank")
      .order("code"),
    supabase
      .from("job_families")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
  ]);

  return (
    <div>
      <PageHeader
        title="Job grades & families"
        description={`Grade structure and job family groupings for ${activeCompany.name}.`}
      />

      <Tabs defaultValue="grades">
        <TabsList>
          <TabsTrigger value="grades">Grades</TabsTrigger>
          <TabsTrigger value="families">Job families</TabsTrigger>
        </TabsList>

        <TabsContent value="grades" className="mt-4 space-y-4">
          {canManage ? (
            <div className="flex justify-end">
              <CreateJobGradeDialog companyId={activeCompany.id} />
            </div>
          ) : null}
          {!grades || grades.length === 0 ? (
            <EmptyState
              title="No job grades yet"
              description={
                canManage
                  ? "Create the first grade to define the grading structure."
                  : "No job grades have been configured for this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Salary band</TableHead>
                    <TableHead>Notice (days)</TableHead>
                    <TableHead>Leave override</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? (
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grades.map((grade) => (
                    <TableRow key={grade.id}>
                      <TableCell className="font-mono text-xs">
                        {grade.code}
                      </TableCell>
                      <TableCell className="font-medium">{grade.name}</TableCell>
                      <TableCell>{grade.level_rank}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {salaryBand(grade)}
                      </TableCell>
                      <TableCell>
                        {grade.notice_period_days ?? "—"}
                      </TableCell>
                      <TableCell>
                        {grade.annual_leave_days_override !== null
                          ? `${grade.annual_leave_days_override} days`
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {grade.is_archived ? (
                          <Badge variant="secondary">Archived</Badge>
                        ) : (
                          <Badge>Active</Badge>
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <EditJobGradeDialog grade={grade} />
                            <ArchiveJobGradeButton grade={grade} />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="families" className="mt-4 space-y-4">
          {canManage ? (
            <div className="flex justify-end">
              <CreateJobFamilyDialog companyId={activeCompany.id} />
            </div>
          ) : null}
          {!families || families.length === 0 ? (
            <EmptyState
              title="No job families yet"
              description={
                canManage
                  ? "Create a job family to group related positions."
                  : "No job families have been configured for this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? (
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {families.map((family) => (
                    <TableRow key={family.id}>
                      <TableCell className="font-mono text-xs">
                        {family.code}
                      </TableCell>
                      <TableCell className="font-medium">
                        {family.name}
                      </TableCell>
                      <TableCell className="max-w-md truncate text-muted-foreground">
                        {family.description ?? "—"}
                      </TableCell>
                      <TableCell>
                        {family.is_archived ? (
                          <Badge variant="secondary">Archived</Badge>
                        ) : (
                          <Badge>Active</Badge>
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <EditJobFamilyDialog family={family} />
                            <ArchiveJobFamilyButton family={family} />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
