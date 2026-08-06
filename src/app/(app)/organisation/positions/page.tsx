import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import type { PositionHeadcountRow } from "@/lib/database/types";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/data/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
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

  // Three name lookups and the headcount resolved once per row. Inside the
  // cells they would run on every render of every column.
  const positionRows = positionList.map((position) => ({
    position,
    headcount: latestHeadcount.get(position.id) ?? null,
    department: position.department_id
      ? (departmentById.get(position.department_id) ?? "—")
      : "—",
    grade: position.job_grade_id
      ? (gradeById.get(position.job_grade_id) ?? "—")
      : "—",
    reportsTo: position.reports_to_position_id
      ? (positionById.get(position.reports_to_position_id) ?? "—")
      : "—",
  }));
  type PositionRow = (typeof positionRows)[number];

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

      <DataTable
        columns={[
          {
            key: "code",
            header: "Code",
            cell: (r) => <span className="font-mono text-xs">{r.position.code}</span>,
          },
          {
            key: "title",
            header: "Title",
            hideLabelInCard: true,
            cell: (r) => <span className="font-medium">{r.position.title}</span>,
          },
          {
            key: "department",
            header: "Department",
            cell: (r) => <span className="text-muted-foreground">{r.department}</span>,
          },
          {
            key: "grade",
            header: "Grade",
            hideOnMobile: true,
            cell: (r) => <span className="text-muted-foreground">{r.grade}</span>,
          },
          {
            key: "reports_to",
            header: "Reports to",
            hideOnMobile: true,
            cell: (r) => <span className="text-muted-foreground">{r.reportsTo}</span>,
          },
          {
            key: "headcount",
            header: "Approved headcount",
            align: "right",
            cell: (r) => (
              <span className="tabular-nums">
                {r.headcount ? r.headcount.approved_count : "—"}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => (
              <StatusBadge
                status={r.position.is_archived ? "archived" : "active"}
              />
            ),
          },
          ...(canManage
            ? [
                {
                  key: "actions",
                  header: "Actions",
                  align: "right" as const,
                  hideLabelInCard: true,
                  cell: (r: PositionRow) => (
                    <div className="flex justify-end gap-1">
                      <EditPositionDialog
                        position={r.position}
                        departments={departmentOptions}
                        families={familyOptions}
                        grades={gradeOptions}
                        positions={positionOptions}
                      />
                      <SetHeadcountDialog
                        position={r.position}
                        latest={
                          r.headcount
                            ? {
                                approved_count: r.headcount.approved_count,
                                planned_count: r.headcount.planned_count,
                              }
                            : null
                        }
                      />
                      <ArchivePositionButton position={r.position} />
                    </div>
                  ),
                },
              ]
            : []),
        ]}
        rows={positionRows}
        rowKey={(r) => r.position.id}
        params={{
          page: 1,
          pageSize: Math.max(positionRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/organisation/positions"
        total={positionRows.length}
        caption="Positions in the organisation"
        emptyTitle="No positions yet"
        emptyDescription={
          canManage
            ? "Add the first position to define the establishment."
            : "No positions are visible to your account."
        }
      />
    </div>
  );
}
