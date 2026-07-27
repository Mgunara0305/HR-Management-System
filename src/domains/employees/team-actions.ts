"use server";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { employeeDisplayName } from "@/domains/employees/queries";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";

function csvCell(value: string | null | undefined): string {
  const v = value ?? "";
  return /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

export interface TeamCsvExport {
  csv: string;
  fileName: string;
  rowCount: number;
}

/**
 * Build a CSV of the caller's DIRECT reports. The report set is re-derived
 * server-side from the caller's own employee record — the client sends
 * nothing. Requires reports.export; excludes identity numbers and personal
 * addresses by construction.
 */
export async function exportTeamCsvAction(): Promise<ActionResult<TeamCsvExport>> {
  try {
    await requirePermission(PERMISSIONS.REPORTS_EXPORT);
    const supabase = await getServerSupabase();

    const { data: myEmployeeId } = await supabase.rpc("current_employee_id");
    if (!myEmployeeId) {
      return fail("NOT_FOUND", "No employee record is linked to your account.");
    }
    const { data: me } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", myEmployeeId)
      .single();

    const { data: assignments } = await supabase
      .from("employee_assignments")
      .select("employee_id, job_title, department_id")
      .eq("manager_employee_id", myEmployeeId)
      .is("effective_to", null)
      .eq("assignment_type", "primary");
    const reportIds = [...new Set((assignments ?? []).map((a) => a.employee_id))];
    if (reportIds.length === 0) {
      return fail("NOT_FOUND", "You have no direct reports to export.");
    }

    const [{ data: employees }, { data: departments }, { data: contracts }] =
      await Promise.all([
        supabase
          .from("employees")
          .select(
            "id, employee_number, first_name, surname, preferred_name, employment_status",
          )
          .in("id", reportIds)
          .eq("record_status", "active")
          .order("surname")
          .order("first_name"),
        supabase.from("departments").select("id, name"),
        supabase
          .from("employee_contracts")
          .select("employee_id, end_date")
          .in("employee_id", reportIds)
          .eq("status", "active"),
      ]);

    const assignmentByEmployee = new Map(
      (assignments ?? []).map((a) => [a.employee_id, a]),
    );
    const departmentNames = new Map(
      (departments ?? []).map((d) => [d.id, d.name]),
    );
    const contractEnd = new Map(
      (contracts ?? []).map((c) => [c.employee_id, c.end_date]),
    );

    const header = [
      "Employee number",
      "Name",
      "Job title",
      "Department",
      "Status",
      "Contract end",
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const e of employees ?? []) {
      const assignment = assignmentByEmployee.get(e.id);
      lines.push(
        [
          e.employee_number,
          employeeDisplayName(e),
          assignment?.job_title,
          assignment?.department_id
            ? departmentNames.get(assignment.department_id)
            : "",
          e.employment_status.replaceAll("_", " "),
          contractEnd.get(e.id) ?? "",
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const rowCount = lines.length - 1;

    await writeAudit({
      action: "employee.team_exported",
      entityType: "employees",
      companyId: me?.company_id ?? null,
      newValues: { row_count: rowCount },
    });

    return ok({
      csv: lines.join("\r\n"),
      fileName: `team-export-${new Date().toISOString().slice(0, 10)}.csv`,
      rowCount,
    });
  } catch (err) {
    return toActionResult(err);
  }
}
