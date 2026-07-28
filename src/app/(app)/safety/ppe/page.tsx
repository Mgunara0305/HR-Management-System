import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  PPE_REPLACEMENT_HORIZON_DAYS,
  daysUntil,
  formatDate,
  formatDateTime,
  plural,
  ppeStatusStyle,
} from "../format";
import { IssuePpeDialog, ReturnPpeDialog, type Option } from "../safety-forms";

export const metadata: Metadata = { title: "PPE" };

const DESCRIPTION =
  "What protective equipment exists, who has been given it, and when it is due to be replaced. PPE is the weakest control there is, so knowing it is present and in date matters.";

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function RestrictedName({ name }: { name: string | null }) {
  if (name) return <>{name}</>;
  return (
    <span className="text-muted-foreground italic">Not visible to your account</span>
  );
}

export default async function PpePage() {
  const ctx = await requirePermission(PERMISSIONS.SAFETY_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="PPE" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;

  const [{ data: canManageRaw }, { data: canInvestigateRaw }] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.SAFETY_MANAGE,
      target_company: activeCompany.id,
    }),
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.SAFETY_INVESTIGATE,
      target_company: activeCompany.id,
    }),
  ]);
  const canIssue = canManageRaw === true || canInvestigateRaw === true;

  const [{ data: types }, { data: issues }, { data: employees }] = await Promise.all([
    supabase.from("ppe_types").select("*").or(scopeFilter).order("code").limit(300),
    supabase
      .from("ppe_issues")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("issued_on", { ascending: false })
      .limit(500),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name, record_status")
      .eq("company_id", activeCompany.id)
      .limit(2000),
  ]);

  const typeRows = types ?? [];
  const issueRows = issues ?? [];
  const employeeRows = employees ?? [];

  const typeById = new Map(typeRows.map((type) => [type.id, type]));
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const employeeOptions: Option[] = employeeRows
    .filter((employee) => employee.record_status === "active")
    .map((employee) => ({
      id: employee.id,
      label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
    }));
  const typeOptions: Option[] = typeRows
    .filter((type) => !type.is_archived)
    .map((type) => ({ id: type.id, label: `${type.code} — ${type.name}` }));

  const onIssue = issueRows.filter((issue) => issue.status === "issued");
  const history = issueRows.filter((issue) => issue.status !== "issued");
  const dueSoon = onIssue.filter((issue) => {
    const days = daysUntil(issue.replacement_due);
    return days !== null && days <= PPE_REPLACEMENT_HORIZON_DAYS;
  });

  const currentRows = [...onIssue].sort((a, b) =>
    (a.replacement_due ?? "9999-12-31").localeCompare(b.replacement_due ?? "9999-12-31"),
  );

  return (
    <div>
      <PageHeader title="PPE" description={`${DESCRIPTION} ${activeCompany.name}.`}>
        <Button asChild variant="outline" size="sm">
          <Link href="/safety">Back to safety</Link>
        </Button>
        {canIssue ? (
          <IssuePpeDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
            ppeTypes={typeOptions}
          />
        ) : null}
      </PageHeader>

      <div className="grid gap-6">
        {/* (a) On issue now */}
        <SectionCard
          title="On issue"
          description={
            dueSoon.length > 0
              ? `${plural(dueSoon.length, "item")} due for replacement within ${PPE_REPLACEMENT_HORIZON_DAYS} days, listed first.`
              : `Nothing is due for replacement within ${PPE_REPLACEMENT_HORIZON_DAYS} days.`
          }
        >
          {currentRows.length === 0 ? (
            <EmptyState
              title="Nothing on issue"
              description={
                canIssue
                  ? "No protective equipment is currently issued to anybody in this company."
                  : "No protective equipment is currently recorded as issued."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Size / serial</TableHead>
                    <TableHead>Replacement due</TableHead>
                    <TableHead>Confirmed</TableHead>
                    <TableHead>Status</TableHead>
                    {canIssue ? <TableHead className="w-20 text-right">In</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {currentRows.map((issue) => {
                    const type = typeById.get(issue.ppe_type_id);
                    const status = ppeStatusStyle(issue.status);
                    const days = daysUntil(issue.replacement_due);
                    const overdue = days !== null && days < 0;
                    const soon =
                      days !== null && days >= 0 && days <= PPE_REPLACEMENT_HORIZON_DAYS;
                    return (
                      <TableRow
                        key={issue.id}
                        className={overdue ? "bg-destructive/10" : undefined}
                      >
                        <TableCell className="font-medium">
                          <RestrictedName
                            name={employeeNameById.get(issue.employee_id) ?? null}
                          />
                        </TableCell>
                        <TableCell>
                          {type ? type.name : "Item not visible"}
                          {issue.quantity > 1 ? (
                            <span className="block text-xs text-muted-foreground">
                              ×{issue.quantity}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(issue.issued_on)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {issue.size ?? "—"}
                          {issue.serial_number ? (
                            <span className="block font-mono text-xs">
                              {issue.serial_number}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(issue.replacement_due)}
                          {days !== null ? (
                            <span
                              className={
                                overdue
                                  ? "block text-xs font-medium text-destructive"
                                  : soon
                                    ? "block text-xs font-medium text-amber-700 dark:text-amber-300"
                                    : "block text-xs text-muted-foreground"
                              }
                            >
                              {overdue
                                ? `${plural(Math.abs(days), "day")} overdue`
                                : `in ${plural(days, "day")}`}
                            </span>
                          ) : (
                            <span className="block text-xs text-muted-foreground">
                              No interval set on this item
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {issue.employee_acknowledged_at ? (
                            formatDateTime(issue.employee_acknowledged_at)
                          ) : (
                            <span className="italic">Not confirmed</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {type?.requires_fit_test ? (
                            <span className="block text-xs text-muted-foreground">
                              {issue.fit_tested_on
                                ? `Fit tested ${formatDate(issue.fit_tested_on)}`
                                : "Fit test not recorded"}
                            </span>
                          ) : null}
                        </TableCell>
                        {canIssue ? (
                          <TableCell className="text-right">
                            <ReturnPpeDialog
                              issueId={issue.id}
                              itemLabel={`${type ? type.name : "Item"} issued ${formatDate(issue.issued_on)}`}
                            />
                          </TableCell>
                        ) : null}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (b) PPE types */}
        <SectionCard
          title="PPE types"
          description="What can be issued, and how long each item lasts. The replacement interval here is what the database uses to set a replacement date when an item is issued — it is not recalculated anywhere else."
        >
          {typeRows.length === 0 ? (
            <EmptyState
              title="No PPE types"
              description="No protective equipment has been defined for this company or the group."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Replace after</TableHead>
                    <TableHead>Fit test</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead className="text-right">On issue</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {typeRows.map((type) => (
                    <TableRow key={type.id}>
                      <TableCell className="font-mono text-xs">{type.code}</TableCell>
                      <TableCell className="font-medium">
                        {type.name}
                        {type.is_archived ? (
                          <Badge variant="outline" className="ml-2">
                            Archived
                          </Badge>
                        ) : null}
                        {type.description ? (
                          <span className="block text-xs text-muted-foreground">
                            {type.description}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {type.replacement_months === null ? (
                          <span className="text-muted-foreground">No interval</span>
                        ) : (
                          plural(type.replacement_months, "month")
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {type.requires_fit_test ? "Required" : "Not required"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {type.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {onIssue.filter((issue) => issue.ppe_type_id === type.id).length}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (c) History */}
        {history.length > 0 ? (
          <SectionCard
            title="Returned, replaced, lost or damaged"
            description="Items no longer on issue. Kept because a pattern of damage or loss is itself a finding."
          >
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Back in</TableHead>
                    <TableHead>Condition</TableHead>
                    <TableHead>Outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((issue) => {
                    const type = typeById.get(issue.ppe_type_id);
                    const status = ppeStatusStyle(issue.status);
                    return (
                      <TableRow key={issue.id}>
                        <TableCell className="font-medium">
                          <RestrictedName
                            name={employeeNameById.get(issue.employee_id) ?? null}
                          />
                        </TableCell>
                        <TableCell>{type ? type.name : "Item not visible"}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(issue.issued_on)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(issue.returned_on)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {issue.condition_on_return ?? "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
