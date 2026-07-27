import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";

/** Serialisable node passed to the client tree component. */
export interface OrgChartNodeData {
  id: string;
  name: string;
  jobTitle: string | null;
  departmentName: string | null;
  directReports: number;
  isActing: boolean;
  children: OrgChartNodeData[];
}

export interface OrgForest {
  roots: OrgChartNodeData[];
  /** All active employees of the company visible to the caller. */
  totalEmployees: number;
  /** Nodes actually rendered after the department filter. */
  visibleCount: number;
}

interface OrgAssignment {
  employee_id: string;
  manager_employee_id: string | null;
  department_id: string | null;
  job_title: string | null;
}

/**
 * Build the reporting forest for a company from active employees and their
 * open primary assignments (two queries, joined in JS — RLS has already
 * filtered every row). Roots are employees without a manager or whose
 * manager is outside the visible set. Cycles are impossible (DB trigger)
 * but the builder still guards with a visited set.
 */
export async function fetchOrgForest(options: {
  companyId: string;
  departmentId?: string;
}): Promise<OrgForest> {
  const supabase = await getServerSupabase();

  const [employeesRes, primaryRes, actingRes, departmentsRes] =
    await Promise.all([
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name")
        .eq("company_id", options.companyId)
        .eq("record_status", "active"),
      supabase
        .from("employee_assignments")
        .select("employee_id, manager_employee_id, department_id, job_title")
        .eq("company_id", options.companyId)
        .eq("assignment_type", "primary")
        .is("effective_to", null),
      supabase
        .from("employee_assignments")
        .select("employee_id")
        .eq("company_id", options.companyId)
        .eq("assignment_type", "acting")
        .is("effective_to", null),
      supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", options.companyId),
    ]);

  const employees = employeesRes.data ?? [];
  const byId = new Map(employees.map((e) => [e.id, e]));
  const visibleIds = new Set(employees.map((e) => e.id));

  const assignmentByEmployee = new Map<string, OrgAssignment>();
  for (const a of primaryRes.data ?? []) {
    if (visibleIds.has(a.employee_id)) assignmentByEmployee.set(a.employee_id, a);
  }
  const actingIds = new Set((actingRes.data ?? []).map((a) => a.employee_id));
  const departmentNames = new Map(
    (departmentsRes.data ?? []).map((d) => [d.id, d.name]),
  );

  // Children map and roots (manager missing or outside the visible set).
  const childIds = new Map<string, string[]>();
  const rootIds: string[] = [];
  for (const e of employees) {
    const managerId =
      assignmentByEmployee.get(e.id)?.manager_employee_id ?? null;
    if (managerId && visibleIds.has(managerId)) {
      const list = childIds.get(managerId) ?? [];
      list.push(e.id);
      childIds.set(managerId, list);
    } else {
      rootIds.push(e.id);
    }
  }

  // Department filter keeps matching nodes plus every ancestor so the path
  // from the root down to each match stays intact.
  let keep: Set<string> | null = null;
  if (options.departmentId) {
    keep = new Set<string>();
    for (const e of employees) {
      if (
        assignmentByEmployee.get(e.id)?.department_id !== options.departmentId
      ) {
        continue;
      }
      let current: string | null = e.id;
      const walked = new Set<string>();
      while (current && visibleIds.has(current) && !walked.has(current)) {
        walked.add(current);
        keep.add(current);
        current =
          assignmentByEmployee.get(current)?.manager_employee_id ?? null;
      }
    }
  }

  const collator = new Intl.Collator("en", { sensitivity: "base" });
  const visited = new Set<string>();

  const build = (id: string): OrgChartNodeData | null => {
    if (visited.has(id)) return null; // defensive: never re-enter a node
    visited.add(id);
    const employee = byId.get(id);
    if (!employee) return null;
    if (keep && !keep.has(id)) return null;
    const assignment = assignmentByEmployee.get(id);
    const children = (childIds.get(id) ?? [])
      .map((childId) => build(childId))
      .filter((n): n is OrgChartNodeData => n !== null)
      .sort((a, b) => collator.compare(a.name, b.name));
    return {
      id,
      name: employeeDisplayName(employee),
      jobTitle: assignment?.job_title ?? null,
      departmentName: assignment?.department_id
        ? (departmentNames.get(assignment.department_id) ?? null)
        : null,
      directReports: (childIds.get(id) ?? []).length,
      isActing: actingIds.has(id),
      children,
    };
  };

  const roots = rootIds
    .map((id) => build(id))
    .filter((n): n is OrgChartNodeData => n !== null)
    .sort((a, b) => collator.compare(a.name, b.name));

  let visibleCount = 0;
  const count = (nodes: OrgChartNodeData[]) => {
    for (const node of nodes) {
      visibleCount += 1;
      count(node.children);
    }
  };
  count(roots);

  return { roots, totalEmployees: employees.length, visibleCount };
}

export interface VacantPosition {
  positionId: string;
  title: string;
  approved: number;
  filled: number;
}

/**
 * Positions of the company whose latest approved headcount exceeds the
 * number of employees currently assigned to the position (open assignments).
 * Positions without any approved headcount row are skipped.
 */
export async function fetchVacantPositions(
  companyId: string,
): Promise<VacantPosition[]> {
  const supabase = await getServerSupabase();
  const today = new Date().toISOString().slice(0, 10);

  const { data: positions } = await supabase
    .from("positions")
    .select("id, title")
    .eq("company_id", companyId)
    .eq("is_archived", false)
    .order("title");
  if (!positions || positions.length === 0) return [];

  const positionIds = positions.map((p) => p.id);
  const [headcountRes, assignmentsRes] = await Promise.all([
    supabase
      .from("position_headcount")
      .select("position_id, approved_count, effective_from")
      .in("position_id", positionIds)
      .lte("effective_from", today)
      .order("effective_from", { ascending: false }),
    supabase
      .from("employee_assignments")
      .select("position_id, employee_id")
      .eq("company_id", companyId)
      .is("effective_to", null)
      .not("position_id", "is", null),
  ]);

  // Rows arrive newest-first; the first row per position is the latest.
  const latestApproved = new Map<string, number>();
  for (const h of headcountRes.data ?? []) {
    if (!latestApproved.has(h.position_id)) {
      latestApproved.set(h.position_id, h.approved_count);
    }
  }

  const filledBy = new Map<string, Set<string>>();
  for (const a of assignmentsRes.data ?? []) {
    if (!a.position_id) continue;
    const set = filledBy.get(a.position_id) ?? new Set<string>();
    set.add(a.employee_id);
    filledBy.set(a.position_id, set);
  }

  const vacancies: VacantPosition[] = [];
  for (const position of positions) {
    const approved = latestApproved.get(position.id);
    if (approved === undefined) continue;
    const filled = filledBy.get(position.id)?.size ?? 0;
    if (filled < approved) {
      vacancies.push({
        positionId: position.id,
        title: position.title,
        approved,
        filled,
      });
    }
  }
  return vacancies;
}
