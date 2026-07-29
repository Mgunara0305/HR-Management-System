import type { Metadata } from "next";
import Link from "next/link";
import { EyeOff, Quote } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  formatAward,
  formatDate,
  plural,
  recognitionStatusStyle,
} from "@/domains/engagement/format";
import {
  GiveRecognitionDialog,
  type EmployeeOption,
  type RecognitionTypeOption,
} from "../engagement-dialogs";

export const metadata: Metadata = { title: "Recognition" };

const DESCRIPTION =
  "Public recognition given to people at this company, and the control to give some.";

export default async function RecognitionPage() {
  // No permission gate: recognition marked public is meant to be seen. Row
  // level security decides what that means — public recognition in your
  // company, anything given to you, and everything if you run engagement.
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Recognition" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const { data: canAwardHere } = await supabase.rpc(
    "user_has_permission_in_company",
    {
      perm: PERMISSIONS.ENGAGEMENT_MANAGE,
      target_company: activeCompany.id,
    },
  );
  const canAward = canAwardHere === true;

  const [{ data: recognitions }, { data: types }, { data: employees }] =
    await Promise.all([
      supabase
        .from("recognitions")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("awarded_on", { ascending: false })
        .limit(100),
      supabase
        .from("recognition_types")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("code"),
      supabase
        .from("employees")
        .select("id, employee_number, first_name, surname, preferred_name")
        .eq("company_id", activeCompany.id)
        .eq("record_status", "active")
        .order("surname")
        .limit(2000),
    ]);

  const recognitionRows = recognitions ?? [];
  const typeRows = types ?? [];
  const employeeRows = employees ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const typeById = new Map(typeRows.map((type) => [type.id, type]));

  const employeeOptions: EmployeeOption[] = employeeRows.map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee),
    employeeNumber: employee.employee_number,
  }));
  const typeOptions: RecognitionTypeOption[] = typeRows.map((type) => ({
    id: type.id,
    code: type.code,
    name: type.name,
    description: type.description,
    hasMonetaryValue: type.has_monetary_value,
    defaultAmount: type.default_amount,
    currencyCode: type.currency_code,
    requiresApproval: type.requires_approval,
    isArchived: type.is_archived,
  }));

  // Two lists, split on the flag the database keeps on each row. The wall is
  // what everybody in the company can see; the rest is visible only because of
  // who you are.
  const wall = recognitionRows.filter(
    (recognition) => recognition.is_public && recognition.status === "awarded",
  );
  const other = recognitionRows.filter((recognition) => !wall.includes(recognition));

  return (
    <div>
      <PageHeader
        title="Recognition"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        <GiveRecognitionDialog
          companyId={activeCompany.id}
          employees={employeeOptions}
          types={typeOptions}
          canAward={canAward}
        />
        {canAward ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/engagement">Engagement</Link>
          </Button>
        ) : null}
      </PageHeader>

      <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        {canAward
          ? "Recognition you record is given straight away. If the award carries a payment that has to be approved, the database will not record it as given until the payment has been approved."
          : "You are nominating rather than awarding: your nomination goes to HR in your name. Nobody can nominate themselves — the database refuses it."}
      </p>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>The wall</CardTitle>
            <CardDescription>
              Recognition given and marked public. Anything a giver kept private
              is not here, whoever is looking.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {wall.length === 0 ? (
              <EmptyState
                title="The wall is empty"
                description="Nobody has been publicly recognised at this company yet. Be the first."
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {wall.map((recognition) => {
                  const type = typeById.get(recognition.recognition_type_id);
                  const award = formatAward(
                    recognition.monetary_amount,
                    recognition.currency_code,
                  );
                  return (
                    <li
                      key={recognition.id}
                      className="rounded-lg border border-l-4 border-l-emerald-500 bg-emerald-50/50 p-4 dark:bg-emerald-950/30"
                    >
                      <p className="text-sm font-medium">
                        {employeeNameById.get(recognition.employee_id) ??
                          "A colleague"}
                      </p>
                      <p className="mt-1 flex gap-2 text-sm">
                        <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span>{recognition.reason}</span>
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{type?.name ?? "Award"}</Badge>
                        {award ? <Badge variant="outline">{award}</Badge> : null}
                        <span className="text-xs text-muted-foreground">
                          {formatDate(recognition.awarded_on)}
                          {recognition.nominated_by_employee_id
                            ? ` · nominated by ${
                                employeeNameById.get(
                                  recognition.nominated_by_employee_id,
                                ) ?? "a colleague"
                              }`
                            : ""}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {other.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Not on the wall</CardTitle>
              <CardDescription>
                {plural(other.length, "record")} you can see for another reason —
                it was given to you, it is still a nomination, or you run
                engagement here. None of it is public.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y rounded-lg border">
                {other.map((recognition) => {
                  const status = recognitionStatusStyle(recognition.status);
                  const type = typeById.get(recognition.recognition_type_id);
                  return (
                    <li key={recognition.id} className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          {employeeNameById.get(recognition.employee_id) ??
                            "A colleague"}
                        </span>
                        <Badge variant="outline">{type?.name ?? "Award"}</Badge>
                        <Badge variant={status.variant} className={status.className}>
                          {status.label}
                        </Badge>
                        {!recognition.is_public ? (
                          <Badge variant="secondary">
                            <EyeOff className="size-3" aria-hidden />
                            Kept private
                          </Badge>
                        ) : null}
                        <span className="text-xs text-muted-foreground">
                          {formatDate(recognition.awarded_on)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {recognition.reason}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
