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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Employees" };

const STATUS_BADGES: Record<string, "default" | "secondary" | "destructive"> = {
  active: "default",
  probation: "secondary",
  on_leave: "secondary",
  suspended: "destructive",
  notice: "secondary",
  terminated: "secondary",
};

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

  const page = Math.max(1, Number(params.page) || 1);
  const showArchived = params.archived === "1";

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
      sort: (params.sort as "name" | "number" | "hired") || "name",
    }),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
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

      {/* Server-side filters via plain GET form */}
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5" method="get">
        <Input
          name="q"
          placeholder="Search name, number, email…"
          defaultValue={params.q ?? ""}
          aria-label="Search employees"
        />
        <select
          name="department"
          defaultValue={params.department ?? ""}
          aria-label="Department"
          className="border-input h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs"
        >
          <option value="">All departments</option>
          {(departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <select
          name="type"
          defaultValue={params.type ?? ""}
          aria-label="Employment type"
          className="border-input h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs"
        >
          <option value="">All types</option>
          {["permanent","fixed_term","contract","temporary","intern","consultant"].map((t) => (
            <option key={t} value={t}>{t.replaceAll("_", " ")}</option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={params.status ?? ""}
          aria-label="Employment status"
          className="border-input h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs"
        >
          <option value="">All statuses</option>
          {["active","probation","on_leave","suspended","notice"].map((s) => (
            <option key={s} value={s}>{s.replaceAll("_", " ")}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="flex-1">Filter</Button>
          {Object.keys(params).some((k) => params[k]) ? (
            <Button asChild variant="ghost"><Link href="/employees">Clear</Link></Button>
          ) : null}
        </div>
        {showArchived ? <input type="hidden" name="archived" value="1" /> : null}
      </form>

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

      {rows.length === 0 ? (
        <EmptyState
          title="No employees found"
          description={
            params.q || params.department || params.type || params.status
              ? "No employees match the current filters."
              : canManage
                ? "Add the first employee with the New employee wizard."
                : "No employee records are visible to your account."
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <Link href={`/employees${qs({ sort: "number" })}`} className="hover:underline">Number</Link>
                  </TableHead>
                  <TableHead>
                    <Link href={`/employees${qs({ sort: "name" })}`} className="hover:underline">Name</Link>
                  </TableHead>
                  <TableHead>Job title</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Manager</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-xs">{e.employee_number}</TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/employees/${e.id}`} className="hover:underline">
                        {employeeDisplayName(e)}
                      </Link>
                    </TableCell>
                    <TableCell>{e.assignment?.job_title ?? "—"}</TableCell>
                    <TableCell>{e.departmentName ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{e.managerName ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {e.employment_type.replaceAll("_", " ")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGES[e.employment_status] ?? "secondary"}>
                        {e.employment_status.replaceAll("_", " ")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-2 md:hidden">
            {rows.map((e) => (
              <Link key={e.id} href={`/employees/${e.id}`} className="rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{employeeDisplayName(e)}</p>
                  <Badge variant={STATUS_BADGES[e.employment_status] ?? "secondary"}>
                    {e.employment_status.replaceAll("_", " ")}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {e.employee_number} · {e.assignment?.job_title ?? "—"}
                  {e.departmentName ? ` · ${e.departmentName}` : ""}
                </p>
              </Link>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between text-sm">
            <p className="text-muted-foreground">
              Page {page} of {totalPages} · {total} total
            </p>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm" disabled={page <= 1}>
                <Link href={`/employees${qs({ page: String(page - 1) })}`}>Previous</Link>
              </Button>
              <Button asChild variant="outline" size="sm" disabled={page >= totalPages}>
                <Link href={`/employees${qs({ page: String(page + 1) })}`}>Next</Link>
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
