import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { employeeDisplayName } from "@/domains/employees/queries";
import { humanise } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ArchiveEmployeeDialog } from "./archive-employee-dialog";
import { ProfileTabs } from "./profile-tabs";

const STATUS_BADGES: Record<string, "default" | "secondary" | "destructive"> = {
  active: "default",
  probation: "secondary",
  on_leave: "secondary",
  suspended: "destructive",
  notice: "secondary",
  terminated: "secondary",
  retired: "secondary",
  deceased: "secondary",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  return { title: employee ? employeeDisplayName(employee) : "Employee" };
}

export default async function EmployeeProfileLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();

  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();
  const { data: completion } = await supabase
    .from("employee_profile_completion")
    .select("completion_percent")
    .eq("employee_id", id)
    .maybeSingle();

  const name = employeeDisplayName(employee);
  const initials = `${(employee.preferred_name?.trim() || employee.first_name).charAt(0)}${employee.surname.charAt(0)}`.toUpperCase();
  const companyName = ctx.companies.find((c) => c.id === employee.company_id)?.name;
  const canTerminate = ctx.permissions.has(PERMISSIONS.EMPLOYEES_TERMINATE);
  const percent = Math.min(100, Math.max(0, completion?.completion_percent ?? 0));

  return (
    <div>
      <Card className="mb-6">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
              <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                {employee.employee_number ?? "No number allocated"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {companyName ? <Badge variant="outline">{companyName}</Badge> : null}
                <Badge variant={STATUS_BADGES[employee.employment_status] ?? "secondary"}>
                  {humanise(employee.employment_status)}
                </Badge>
                <Badge variant="secondary">{humanise(employee.employment_type)}</Badge>
                {employee.record_status === "archived" ? (
                  <Badge variant="destructive">Archived</Badge>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-56 sm:items-end">
            <div className="w-full">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Profile completion</span>
                <span className="font-medium text-foreground">{percent}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Profile completion"
                className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
            {canTerminate && employee.record_status === "active" ? (
              <ArchiveEmployeeDialog employeeId={employee.id} employeeName={name} />
            ) : null}
          </div>
        </CardContent>
      </Card>

      <ProfileTabs base={`/employees/${employee.id}`} />

      <div className="mt-6">{children}</div>
    </div>
  );
}
