import Link from "next/link";
import { notFound } from "next/navigation";

import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { employeeDisplayName } from "@/domains/employees/queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Fact, FactGrid } from "./facts";

export default async function EmployeeOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();
  const supabase = await getServerSupabase();

  const [
    { data: assignment },
    dependantsRes,
    qualificationsRes,
    documentsRes,
    { data: history },
  ] = await Promise.all([
    supabase
      .from("employee_assignments")
      .select("*")
      .eq("employee_id", id)
      .is("effective_to", null)
      .eq("assignment_type", "primary")
      .maybeSingle(),
    supabase
      .from("dependants")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", id),
    supabase
      .from("employee_qualifications")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", id),
    supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", id)
      .eq("status", "active"),
    supabase
      .from("employee_history")
      .select("id, change_type, effective_date, reason")
      .eq("employee_id", id)
      .order("effective_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  // Resolve organisation and manager names (each read passes RLS on its own).
  const [department, branch, manager] = await Promise.all([
    assignment?.department_id
      ? supabase
          .from("departments")
          .select("name")
          .eq("id", assignment.department_id)
          .maybeSingle()
          .then((r) => r.data?.name ?? null)
      : Promise.resolve(null),
    assignment?.branch_id
      ? supabase
          .from("branches")
          .select("name")
          .eq("id", assignment.branch_id)
          .maybeSingle()
          .then((r) => r.data?.name ?? null)
      : Promise.resolve(null),
    assignment?.manager_employee_id
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .eq("id", assignment.manager_employee_id)
          .maybeSingle()
          .then((r) => r.data ?? null)
      : Promise.resolve(null),
  ]);

  const counts = [
    { label: "Dependants", value: dependantsRes.count ?? 0, href: `/employees/${id}/family` },
    { label: "Qualifications", value: qualificationsRes.count ?? 0, href: `/employees/${id}/talent` },
    { label: "Active documents", value: documentsRes.count ?? 0, href: `/employees/${id}/documents` },
  ];

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>At a glance</CardTitle>
        </CardHeader>
        <CardContent>
          <FactGrid>
            <Fact label="Employee number">
              <span className="font-mono text-xs">{employee.employee_number ?? "—"}</span>
            </Fact>
            <Fact label="Job title">{assignment?.job_title ?? "—"}</Fact>
            <Fact label="Department">{department ?? "—"}</Fact>
            <Fact label="Branch">{branch ?? "—"}</Fact>
            <Fact label="Manager">
              {manager ? (
                <Link href={`/employees/${manager.id}`} className="hover:underline">
                  {employeeDisplayName(manager)}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Hire date">{formatDate(employee.original_hire_date)}</Fact>
            <Fact label="Type">{humanise(employee.employment_type)}</Fact>
            <Fact label="Status">{humanise(employee.employment_status)}</Fact>
            <Fact label="Work email">{employee.work_email ?? "—"}</Fact>
            <Fact label="Phone">{employee.phone ?? "—"}</Fact>
          </FactGrid>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        {counts.map((c) => (
          <Link key={c.label} href={c.href} className="group">
            <Card size="sm" className="transition-colors group-hover:ring-primary/40">
              <CardContent>
                <p className="text-2xl font-semibold">{c.value}</p>
                <p className="text-sm text-muted-foreground">{c.label}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent history</CardTitle>
          <Link
            href={`/employees/${id}/history`}
            className="text-sm text-muted-foreground hover:underline"
          >
            View full history
          </Link>
        </CardHeader>
        <CardContent>
          {(history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No history recorded yet.</p>
          ) : (
            <ul className="grid gap-3">
              {(history ?? []).map((h) => (
                <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b pb-3 text-sm last:border-0 last:pb-0">
                  <span className="font-medium capitalize">{humanise(h.change_type)}</span>
                  <span className="text-muted-foreground">{formatDate(h.effective_date)}</span>
                  {h.reason ? (
                    <span className="w-full text-muted-foreground sm:w-auto">{h.reason}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
