import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getActiveCompany } from "@/lib/company-context";
import { getGrievancesSupabase } from "@/domains/grievances/database";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import {
  categoryLabel,
  formatDate,
  formatDateTime,
  stageStyle,
  statusStyle,
} from "@/domains/grievances/format";
import {
  FollowUpForm,
  RaiseGrievanceForm,
  ReportConcernForm,
  type DepartmentOption,
} from "./concern-forms";

export const metadata: Metadata = { title: "Raise a concern" };

export default async function ConcernsPage() {
  // No permission gate. Every employee must be able to raise a concern, and
  // the routes below are the ones that make that true.
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);

  const supabase = await getGrievancesSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");

  const { data: employee } = employeeId
    ? await supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", employeeId)
        .maybeSingle()
    : { data: null };

  const companyId = employee?.company_id ?? activeCompany?.id ?? null;

  const [{ data: departments }, { data: grievances }] = await Promise.all([
    companyId
      ? supabase
          .from("departments")
          .select("id, name")
          .eq("company_id", companyId)
          .order("name")
      : Promise.resolve({ data: [] }),
    employeeId
      ? supabase
          .from("grievances")
          .select("*")
          .eq("raised_by_employee_id", employeeId)
          .order("raised_on", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const departmentOptions: DepartmentOption[] = (departments ?? []).map(
    (department) => ({ id: department.id, name: department.name }),
  );
  const grievanceRows = grievances ?? [];

  return (
    <div>
      <PageHeader
        title="Raise a concern"
        description="Three separate routes. Which one you need depends on whether the problem is about how you are being treated, or about something seriously wrong at work."
      />

      <div className="grid gap-6">
        {/* 1. Grievance */}
        <Card>
          <CardHeader>
            <CardTitle>Raise a grievance</CardTitle>
            <CardDescription>
              For a problem with how you are being treated at work — your
              manager, a colleague, your workload, your pay or conditions. It
              goes to HR in your name, because a grievance has to be looked into
              with you. The person it is about is not given access to it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {employeeId ? (
              <RaiseGrievanceForm departments={departmentOptions} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No employee record is linked to your account, so a grievance
                cannot be raised in your name. Contact HR, or use the anonymous
                route below.
              </p>
            )}
          </CardContent>
        </Card>

        {/* 2. Whistleblowing */}
        <Card>
          <CardHeader>
            <CardTitle>Report a serious concern</CardTitle>
            <CardDescription>
              For wrongdoing rather than personal treatment: fraud, theft,
              corruption, danger to health or safety, misuse of personal data, or
              similar. You can send it anonymously or in your own name. Reports
              go to a small group outside the usual management line.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {companyId ? (
              <ReportConcernForm companyId={companyId} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Your account has no company visibility, so a report cannot be
                filed here. Contact your administrator.
              </p>
            )}
          </CardContent>
        </Card>

        {/* 3. Follow up */}
        <Card>
          <CardHeader>
            <CardTitle>Follow up an anonymous report</CardTitle>
            <CardDescription>
              If you reported something anonymously, enter the reference and the
              access code you were given. They are the only way in: an anonymous
              report is not attached to any account, so signing in does not find
              it for you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FollowUpForm />
          </CardContent>
        </Card>

        {/* Own grievances */}
        <Card>
          <CardHeader>
            <CardTitle>Your grievances</CardTitle>
            <CardDescription>
              Grievances you have raised, and where each one has got to.
              Anonymous reports are not listed here — nothing links them to you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {grievanceRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                You have not raised a grievance.
              </p>
            ) : (
              <ol className="grid gap-3">
                {grievanceRows.map((grievance) => {
                  const stage = stageStyle(grievance.stage);
                  const status = statusStyle(grievance.status);
                  return (
                    <li key={grievance.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {grievance.reference ?? "No reference"}
                        </span>
                        <StatusBadge
                          status={grievance.stage}
                          label={stage.label}
                          tone={stage.tone}
                        />
                        <StatusBadge
                          status={grievance.status}
                          label={status.label}
                          tone={status.tone}
                        />
                        <span className="text-xs text-muted-foreground">
                          {categoryLabel(grievance.category)} · raised{" "}
                          {formatDate(grievance.raised_on)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm">{grievance.summary}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {grievance.acknowledged_at
                          ? `Acknowledged ${formatDateTime(grievance.acknowledged_at)}`
                          : "Not yet acknowledged"}
                        {grievance.target_resolution_date
                          ? ` · answer expected by ${formatDate(
                              grievance.target_resolution_date,
                            )}`
                          : ""}
                      </p>
                      {grievance.outcome ? (
                        <div className="mt-3 rounded-md border bg-muted/40 p-3">
                          <p className="text-xs uppercase text-muted-foreground">
                            Outcome
                          </p>
                          <p className="mt-0.5 text-sm">{grievance.outcome}</p>
                          {grievance.outcome_reason ? (
                            <p className="mt-2 text-sm whitespace-pre-line">
                              {grievance.outcome_reason}
                            </p>
                          ) : null}
                          <p className="mt-2 text-xs text-muted-foreground">
                            If you do not accept this, say so to HR and ask for it
                            to go to the appeal stage.
                          </p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
