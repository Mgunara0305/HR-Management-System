import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import type {
  EmployeeAssignmentRow,
  EmployeeRow,
} from "@/lib/database/types";

/** Directory filters — all optional; RLS supplies the hard boundary. */
export interface EmployeeDirectoryFilters {
  companyId?: string;
  search?: string;
  departmentId?: string;
  branchId?: string;
  employmentType?: string;
  employmentStatus?: string;
  recordStatus?: "active" | "archived";
  contractExpiringDays?: number;
  page?: number;
  pageSize?: number;
  sort?: "name" | "number" | "hired";
}

export interface DirectoryEmployee extends EmployeeRow {
  assignment?: EmployeeAssignmentRow | null;
  departmentName?: string | null;
  branchName?: string | null;
  managerName?: string | null;
}

/**
 * Server-side filtered, paginated directory. Two-step fetch (employees →
 * open assignments for the page) keeps queries simple and index-friendly;
 * every row the caller sees has already passed RLS.
 */
export async function fetchEmployeeDirectory(
  filters: EmployeeDirectoryFilters,
): Promise<{ rows: DirectoryEmployee[]; total: number; page: number; pageSize: number }> {
  const supabase = await getServerSupabase();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(10, filters.pageSize ?? 20));

  let query = supabase
    .from("employees")
    .select("*", { count: "exact" })
    .eq("record_status", filters.recordStatus ?? "active");

  if (filters.companyId) query = query.eq("company_id", filters.companyId);
  if (filters.employmentType) query = query.eq("employment_type", filters.employmentType);
  if (filters.employmentStatus) query = query.eq("employment_status", filters.employmentStatus);
  if (filters.search) {
    const s = filters.search.replace(/[%_]/g, "").trim();
    if (s) {
      query = query.or(
        `first_name.ilike.%${s}%,surname.ilike.%${s}%,employee_number.ilike.%${s}%,work_email.ilike.%${s}%,preferred_name.ilike.%${s}%`,
      );
    }
  }

  if (filters.sort === "number") query = query.order("employee_number");
  else if (filters.sort === "hired")
    query = query.order("original_hire_date", { ascending: false, nullsFirst: false });
  else query = query.order("surname").order("first_name");

  const { data: employees, count } = await query.range(
    (page - 1) * pageSize,
    page * pageSize - 1,
  );

  let rows: DirectoryEmployee[] = employees ?? [];
  if (rows.length > 0) {
    const ids = rows.map((e) => e.id);
    const [{ data: assignments }, deptRes, branchRes] = await Promise.all([
      supabase
        .from("employee_assignments")
        .select("*")
        .in("employee_id", ids)
        .is("effective_to", null)
        .eq("assignment_type", "primary"),
      supabase.from("departments").select("id, name"),
      supabase.from("branches").select("id, name"),
    ]);

    const deptNames = new Map((deptRes.data ?? []).map((d) => [d.id, d.name]));
    const branchNames = new Map((branchRes.data ?? []).map((b) => [b.id, b.name]));
    const byEmployee = new Map(
      (assignments ?? []).map((a) => [a.employee_id, a]),
    );

    // Managers referenced by this page (a second RLS-checked read).
    const managerIds = [
      ...new Set(
        (assignments ?? [])
          .map((a) => a.manager_employee_id)
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const managerNames = new Map<string, string>();
    if (managerIds.length > 0) {
      const { data: managers } = await supabase
        .from("employees")
        .select("id, first_name, surname")
        .in("id", managerIds);
      for (const m of managers ?? []) {
        managerNames.set(m.id, `${m.first_name} ${m.surname}`.trim());
      }
    }

    // Optional contract-expiry filter joins on the page rows only.
    let expiringIds: Set<string> | null = null;
    if (filters.contractExpiringDays) {
      const horizon = new Date();
      horizon.setDate(horizon.getDate() + filters.contractExpiringDays);
      const { data: contracts } = await supabase
        .from("employee_contracts")
        .select("employee_id, end_date")
        .in("employee_id", ids)
        .eq("status", "active")
        .not("end_date", "is", null)
        .lte("end_date", horizon.toISOString().slice(0, 10));
      expiringIds = new Set((contracts ?? []).map((c) => c.employee_id));
    }

    rows = rows
      .filter((e) => !expiringIds || expiringIds.has(e.id))
      .map((e) => {
        const assignment = byEmployee.get(e.id) ?? null;
        return {
          ...e,
          assignment,
          departmentName: assignment?.department_id
            ? (deptNames.get(assignment.department_id) ?? null)
            : null,
          branchName: assignment?.branch_id
            ? (branchNames.get(assignment.branch_id) ?? null)
            : null,
          managerName: assignment?.manager_employee_id
            ? (managerNames.get(assignment.manager_employee_id) ?? null)
            : null,
        };
      });

    if (filters.departmentId) {
      rows = rows.filter((r) => r.assignment?.department_id === filters.departmentId);
    }
    if (filters.branchId) {
      rows = rows.filter((r) => r.assignment?.branch_id === filters.branchId);
    }
  }

  return { rows, total: count ?? rows.length, page, pageSize };
}

export function employeeDisplayName(e: {
  first_name: string;
  surname: string;
  preferred_name?: string | null;
}): string {
  const first = e.preferred_name?.trim() || e.first_name;
  return `${first} ${e.surname}`.trim();
}
