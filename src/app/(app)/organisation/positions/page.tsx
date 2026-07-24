import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import type { PositionHeadcountRow } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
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
  ArchivePositionButton,
  CreatePositionDialog,
  EditPositionDialog,
  SetHeadcountDialog,
  type SelectOption,
} from "./position-forms";

export const metadata: Metadata = { title: "Positions" };

export default async function PositionsPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Positions"
          description="Established posts, reporting lines, and approved headcount."
        />
        <EmptyState
          title="No company available"
          description="Create a company under Organisation → Companies before defining positions."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [
    { data: positions },
    { data: departments },
    { data: families },
    { data: grades },
  ] = await Promise.all([
    supabase
      .from("positions")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("code"),
    supabase
      .from("departments")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("job_families")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("job_grades")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("level_rank"),
  ]);

  const positionList = positions ?? [];

  // Latest effective headcount per position, resolved in JS: rows are ordered
  // newest-first, so the first row seen per position wins.
  const latestHeadcount = new Map<string, PositionHeadcountRow>();
  if (positionList.length > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: headcountRows } = await supabase
      .from("position_headcount")
      .select("*")
      .in(
        "position_id",
        positionList.map((p) => p.id),
      )
      .lte("effective_from", today)
      .order("effective_from", { ascending: false })
      .order("created_at", { ascending: false });
    for (const row of headcountRows ?? []) {
      if (!latestHeadcount.has(row.position_id)) {
        latestHeadcount.set(row.position_id, row);
      }
    }
  }

  const departmentById = new Map(
    (departments ?? []).map((d) => [d.id, d.name]),
  );
  const gradeById = new Map((grades ?? []).map((g) => [g.id, g.name]));
  const positionById = new Map(positionList.map((p) => [p.id, p.title]));

  const departmentOptions: SelectOption[] = (departments ?? []).map((d) => ({
    id: d.id,
    label: `${d.name} (${d.code})`,
  }));
  const familyOptions: SelectOption[] = (families ?? []).map((f) => ({
    id: f.id,
    label: `${f.name} (${f.code})`,
  }));
  const gradeOptions: SelectOption[] = (grades ?? []).map((g) => ({
    id: g.id,
    label: `${g.name} (${g.code})`,
  }));
  const positionOptions: SelectOption[] = positionList
    .filter((p) => !p.is_archived)
    .map((p) => ({ id: p.id, label: `${p.title} (${p.code})` }));

  return (
    <div>
      <PageHeader
        title="Positions"
        description={`Established posts and approved headcount for ${activeCompany.name}.`}
      >
        {canManage ? (
          <CreatePositionDialog
            companyId={activeCompany.id}
            departments={departmentOptions}
            families={familyOptions}
            grades={gradeOptions}
            positions={positionOptions}
          />
        ) : null}
      </PageHeader>

      {positionList.length === 0 ? (
        <EmptyState
          title="No positions yet"
          description={
            canManage
              ? "Create the first position to start building the establishment."
              : "No positions have been defined for this company."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Grade</TableHead>
                <TableHead>Reports to</TableHead>
                <TableHead>Approved headcount</TableHead>
                <TableHead>Status</TableHead>
                {canManage ? (
                  <TableHead className="w-32 text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {positionList.map((position) => {
                const headcount = latestHeadcount.get(position.id) ?? null;
                return (
                  <TableRow key={position.id}>
                    <TableCell className="font-mono text-xs">
                      {position.code}
                    </TableCell>
                    <TableCell className="font-medium">
                      {position.title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {position.department_id
                        ? (departmentById.get(position.department_id) ?? "—")
                        : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {position.job_grade_id
                        ? (gradeById.get(position.job_grade_id) ?? "—")
                        : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {position.reports_to_position_id
                        ? (positionById.get(position.reports_to_position_id) ??
                          "—")
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {headcount ? headcount.approved_count : "—"}
                    </TableCell>
                    <TableCell>
                      {position.is_archived ? (
                        <Badge variant="secondary">Archived</Badge>
                      ) : (
                        <Badge>Active</Badge>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <EditPositionDialog
                            position={position}
                            departments={departmentOptions}
                            families={familyOptions}
                            grades={gradeOptions}
                            positions={positionOptions}
                          />
                          <SetHeadcountDialog
                            position={position}
                            latest={
                              headcount
                                ? {
                                    approved_count: headcount.approved_count,
                                    planned_count: headcount.planned_count,
                                  }
                                : null
                            }
                          />
                          <ArchivePositionButton position={position} />
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
