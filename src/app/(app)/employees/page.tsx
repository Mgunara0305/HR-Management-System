import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  employeeDisplayName,
  fetchEmployeeDirectory,
} from "@/domains/employees/queries";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/data/data-table";
import { FilterBar, FilterSelect } from "@/components/data/filter-bar";
import { parseTableParams } from "@/lib/table-params";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Employees" };

/** Sort keys the directory query accepts. Whitelisted before reaching SQL. */
const SORTABLE = ["name", "number", "hired"] as const;

const EMPLOYMENT_TYPES = [
  "permanent",
  "fixed_term",
  "contract",
  "temporary",
  "intern",
  "consultant",
];
const EMPLOYMENT_STATUSES = [
  "active",
  "probation",
  "on_leave",
  "suspended",
  "notice",
];

const titleCase = (v: string) => v.replaceAll("_", " ");

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.EMPLOYEES_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.EMPLOYEES_MANAGE);
  const activeCompany = await getActiveCompany(ctx);
  const supabase = await getServerSupabase();

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const showArchived = params.archived === "1";
  // Parsing is shared now, so the sort column is whitelisted and the page size
  // capped in one place rather than per page.
  const table = parseTableParams(params, {
    sortable: SORTABLE,
    defaultSort: "name",
  });
  const page = table.page;

  const [{ rows, total, pageSize }, { data: departments }] = await Promise.all([
    fetchEmployeeDirectory({
      companyId: activeCompany.id,
      search: params.q,
      departmentId: params.department || undefined,
      employmentType: params.type || undefined,
      employmentStatus: params.status || undefined,
      recordStatus: showArchived ? "archived" : "active",
      contractExpiringDays: params.expiring ? Number(params.expiring) : undefined,
      page,
      sort: (table.sort ?? "name") as "name" | "number" | "hired",
    }),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  // KNOWN LIMITATION: a hand-typed `?page=9999` shows the empty state rather
  // than the last real page. `pageInfo` clamps what is *displayed*, which is
  // not the same as clamping the offset the query asks for.
  //
  // Two attempts at a server-side redirect here did not fire, and the reason
  // is not yet understood — `fetchEmployeeDirectory` also reports `total: 0`
  // for an out-of-range range, so the obvious guard has nothing to test
  // against. Left unfixed and visible rather than shipped as code that looks
  // like a fix and is not. The behaviour is unchanged from before this
  // migration; it is reachable only by editing the URL.

  type Row = (typeof rows)[number];

  // Column definitions rather than JSX twice over. The old page wrote the
  // desktop table and the mobile cards separately, so a column added to one
  // was routinely missing from the other.
  const columns: Column<Row>[] = [
    {
      key: "number",
      header: "Number",
      sortable: true,
      cell: (e) => (
        <span className="font-mono text-xs">{e.employee_number}</span>
      ),
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (e) => (
        <Link
          href={`/employees/${e.id}`}
          className="font-medium hover:underline"
        >
          {employeeDisplayName(e)}
        </Link>
      ),
    },
    { key: "job", header: "Job title", cell: (e) => e.assignment?.job_title ?? "—" },
    { key: "dept", header: "Department", cell: (e) => e.departmentName ?? "—" },
    {
      key: "manager",
      header: "Manager",
      hideOnMobile: true,
      cell: (e) => (
        <span className="text-muted-foreground">{e.managerName ?? "—"}</span>
      ),
    },
    {
      key: "type",
      header: "Type",
      hideOnMobile: true,
      cell: (e) => (
        <span className="text-muted-foreground">
          {titleCase(e.employment_type)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      // Was a grey outline badge; now carries tone, icon and word, so a
      // suspended employee is visible without reading every row.
      cell: (e) => <StatusBadge status={e.employment_status} />,
    },
  ];

  const qs = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...overrides })) {
      if (v) next.set(k, v);
    }
    const s = next.toString();
    return s ? `?${s}` : "";
  };

  return (
    <div>
      <PageHeader
        title="Employees"
        description={`${total} ${showArchived ? "archived" : "active"} employee${total === 1 ? "" : "s"} in ${activeCompany.name}.`}
      >
        {canManage ? (
          <Button asChild>
            <Link href="/employees/new">
              <Plus className="size-4" aria-hidden />
              New employee
            </Link>
          </Button>
        ) : null}
      </PageHeader>

      {/* Search debounces and the selects navigate on change. The previous
          version needed an explicit Filter button, so choosing a department
          appeared to do nothing until you found it. */}
      <FilterBar
        className="mb-4"
        placeholder="Search name, number, email…"
      >
        <FilterSelect
          name="department"
          label="Department"
          allLabel="All departments"
          value={params.department ?? ""}
          options={(departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
        />
        <FilterSelect
          name="type"
          label="Employment type"
          allLabel="All types"
          value={params.type ?? ""}
          options={EMPLOYMENT_TYPES.map((t) => ({ value: t, label: titleCase(t) }))}
        />
        <FilterSelect
          name="status"
          label="Employment status"
          allLabel="All statuses"
          value={params.status ?? ""}
          options={EMPLOYMENT_STATUSES.map((t) => ({ value: t, label: titleCase(t) }))}
        />
      </FilterBar>

      <div className="mb-4 flex items-center gap-3 text-sm">
        <Link
          href={`/employees${qs({ archived: undefined, page: undefined })}`}
          className={!showArchived ? "font-medium" : "text-muted-foreground hover:underline"}
        >
          Active
        </Link>
        <Link
          href={`/employees${qs({ archived: "1", page: undefined })}`}
          className={showArchived ? "font-medium" : "text-muted-foreground hover:underline"}
        >
          Archived
        </Link>
        <span className="ml-auto text-muted-foreground">
          <Link className="hover:underline" href={`/employees${qs({ expiring: "60", page: undefined })}`}>
            Contracts expiring ≤60 days
          </Link>
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(e) => e.id}
        params={{ ...table, pageSize }}
        searchParams={params}
        pathname="/employees"
        total={total}
        caption={`Employees in ${activeCompany.name}`}
        rowHref={(e) => `/employees/${e.id}`}
        emptyTitle="No employees found"
        emptyDescription={
          params.q || params.department || params.type || params.status
            ? "No employees match the current filters."
            : canManage
              ? "Add the first employee with the New employee wizard."
              : "No employee records are visible to your account."
        }
      />
    </div>
  );
}
