import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, BadgeCheck } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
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
  assetStatusStyle,
  assignmentStatusStyle,
  conditionStyle,
  daysUntil,
  formatDate,
  formatDateTime,
  formatMoney,
  incidentStatusStyle,
  incidentTypeStyle,
  plural,
  recoveryDecisionStyle,
  titleise,
} from "../format";
import {
  AssetDialog,
  IssueAssetDialog,
  RecordIncidentDialog,
  RecoveryDecisionDialog,
  ReturnAssetDialog,
  type Option,
} from "../asset-forms";

export const metadata: Metadata = { title: "Asset" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

/**
 * One asset: who has it, everybody who has had it, and everything that has gone
 * wrong with it.
 *
 * A row the caller's RLS hides is indistinguishable from one that does not
 * exist, and both are answered with `notFound()` rather than with a message
 * that would confirm the asset is real.
 */
export default async function AssetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.ASSETS_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: asset } = await supabase
    .from("assets")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!asset) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.ASSETS_MANAGE);
  const canAssign = ctx.permissions.has(PERMISSIONS.ASSETS_ASSIGN);
  const canWriteOff = ctx.permissions.has(PERMISSIONS.ASSETS_WRITE_OFF);
  const currency = asset.currency_code ?? "USD";

  const [
    { data: categories },
    { data: assignments },
    { data: incidents },
    { data: employees },
    { data: branches },
    { data: departments },
  ] = await Promise.all([
    supabase
      .from("asset_categories")
      .select("*")
      .or(`company_id.eq.${asset.company_id},company_id.is.null`)
      .order("code")
      .limit(300),
    supabase
      .from("asset_assignments")
      .select("*")
      .eq("asset_id", asset.id)
      .order("issued_on", { ascending: false })
      .limit(200),
    supabase
      .from("asset_incidents")
      .select("*")
      .eq("asset_id", asset.id)
      .order("occurred_on", { ascending: false })
      .limit(100),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", asset.company_id)
      .order("surname")
      .limit(2000),
    supabase
      .from("branches")
      .select("id, name")
      .eq("company_id", asset.company_id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", asset.company_id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  const categoryRows = categories ?? [];
  const assignmentRows = assignments ?? [];
  const incidentRows = incidents ?? [];
  const employeeRows = employees ?? [];

  const actorIds = [
    ...new Set(
      [
        ...assignmentRows.map((assignment) => assignment.issued_by),
        ...assignmentRows.map((assignment) => assignment.received_by),
        ...incidentRows.map((incident) => incident.decided_by),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] as { id: string; full_name: string }[] };

  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const category = categoryRows.find((row) => row.id === asset.category_id) ?? null;

  const employeeName = (employeeId: string | null): string =>
    employeeId === null
      ? "—"
      : (employeeNameById.get(employeeId) ?? "Someone outside your view");

  const live = assignmentRows.find((assignment) => assignment.status === "issued") ?? null;
  const past = assignmentRows.filter((assignment) => assignment.status !== "issued");
  const overdueDays = daysUntil(live?.expected_return_date);
  const overdue = overdueDays !== null && overdueDays < 0;
  const undecidedIncidents = incidentRows.filter(
    (incident) => incident.recovery_decision === "undecided",
  );

  const status = assetStatusStyle(asset.status);
  const condition = conditionStyle(asset.condition);

  const employeeOptions: Option[] = employeeRows.map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));
  const assignmentOptions: Option[] = assignmentRows.map((assignment) => ({
    id: assignment.id,
    label: `${employeeName(assignment.employee_id)} — issued ${formatDate(
      assignment.issued_on,
    )}`,
  }));
  const categoryOptions: Option[] = categoryRows
    .filter((row) => !row.is_archived || row.id === asset.category_id)
    .map((row) => ({ id: row.id, label: `${row.code} — ${row.name}` }));
  const branchOptions: Option[] = (branches ?? []).map((branch) => ({
    id: branch.id,
    label: branch.name,
  }));
  const departmentOptions: Option[] = (departments ?? []).map((department) => ({
    id: department.id,
    label: department.name,
  }));

  const assetLabel = `${asset.asset_tag} — ${asset.name}`;

  return (
    <div>
      <PageHeader
        title={asset.asset_tag}
        description={`${asset.name}${
          category ? ` · ${category.name}` : ""
        }${asset.make || asset.model ? ` · ${[asset.make, asset.model].filter(Boolean).join(" ")}` : ""}`}
      >
        <Button asChild variant="ghost">
          <Link href="/assets">← Register</Link>
        </Button>
        {(canAssign || canManage) && asset.status === "available" ? (
          <IssueAssetDialog
            employees={employeeOptions}
            assets={[]}
            assetId={asset.id}
            triggerLabel="Issue this item"
          />
        ) : null}
        {canManage ? (
          <AssetDialog
            companyId={asset.company_id}
            categories={categoryOptions}
            branches={branchOptions}
            departments={departmentOptions}
            defaultCurrency={currency}
            asset={{
              id: asset.id,
              category_id: asset.category_id,
              asset_tag: asset.asset_tag,
              name: asset.name,
              description: asset.description,
              serial_number: asset.serial_number,
              make: asset.make,
              model: asset.model,
              branch_id: asset.branch_id,
              department_id: asset.department_id,
              purchase_date: asset.purchase_date,
              purchase_cost: asset.purchase_cost,
              currency_code: asset.currency_code,
              supplier: asset.supplier,
              warranty_expires_on: asset.warranty_expires_on,
              condition: asset.condition,
              notes: asset.notes,
            }}
          />
        ) : null}
        {canWriteOff || canManage ? (
          <RecordIncidentDialog
            assetId={asset.id}
            assetLabel={assetLabel}
            assignments={assignmentOptions}
            employees={employeeOptions}
            defaultCurrency={currency}
            defaultEmployeeId={live?.employee_id}
            defaultAssignmentId={live?.id}
          />
        ) : null}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant={condition.variant} className={condition.className}>
          {condition.label}
        </Badge>
        {category ? (
          <Badge variant="outline">
            {category.requires_return ? "Must be returned" : "Not expected back"}
          </Badge>
        ) : null}
      </div>

      {overdue ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            This item was due back on {formatDate(live?.expected_return_date)} —{" "}
            {plural(Math.abs(overdueDays ?? 0), "day")} ago — and is still recorded
            as held.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Current holder */}
        <Card>
          <CardHeader>
            <CardTitle>Current holder</CardTitle>
            <CardDescription>
              An assignment is an accountability record: it names the person who has
              the item. Only that person can confirm they have it, which is why no
              control here does it for them.
            </CardDescription>
            {live && (canAssign || canManage) ? (
              <CardAction>
                <ReturnAssetDialog
                  assignmentId={live.id}
                  assetLabel={assetLabel}
                  issuedOn={live.issued_on}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {live === null ? (
              <EmptyState
                title="Nobody is holding this item"
                description={
                  asset.status === "available"
                    ? "It is available to be issued."
                    : `The register records it as ${assetStatusStyle(asset.status).label.toLowerCase()}, so it is not available for issue.`
                }
              />
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Held by">
                  <span className="font-medium">
                    {employeeName(live.employee_id)}
                  </span>
                </Field>
                <Field label="Issued on">{formatDate(live.issued_on)}</Field>
                <Field label="Due back">
                  {live.expected_return_date === null ? (
                    <span className="text-muted-foreground">
                      No fixed return date
                    </span>
                  ) : (
                    <span className={overdue ? "font-medium text-destructive" : ""}>
                      {formatDate(live.expected_return_date)}
                    </span>
                  )}
                </Field>
                <Field label="Condition when handed over">
                  {conditionStyle(live.condition_on_issue).label}
                </Field>
                <Field label="Issued by">
                  {live.issued_by
                    ? (actorNameById.get(live.issued_by) ?? "Unknown user")
                    : "—"}
                </Field>
                <Field label="Confirmed by the holder">
                  {live.acknowledged_at ? (
                    <span className="inline-flex items-center gap-1.5">
                      <BadgeCheck
                        className="size-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden
                      />
                      {formatDateTime(live.acknowledged_at)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">
                      Not yet — the handover is recorded, the confirmation is not
                    </span>
                  )}
                </Field>
                {live.purpose ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Field label="What it is for">{live.purpose}</Field>
                  </div>
                ) : null}
                {live.acknowledgement_note ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Field label="The holder's note">
                      {live.acknowledgement_note}
                    </Field>
                  </div>
                ) : null}
              </dl>
            )}
          </CardContent>
        </Card>

        {/* Details */}
        <Card>
          <CardHeader>
            <CardTitle>Item</CardTitle>
            <CardDescription>
              What was registered about this item. The purchase cost is the ceiling
              on any cost recovery, so it is worth having.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Serial number">
                {asset.serial_number ? (
                  <span className="font-mono text-xs">{asset.serial_number}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </Field>
              <Field label="Make and model">
                {[asset.make, asset.model].filter(Boolean).join(" ") || "—"}
              </Field>
              <Field label="Supplier">{asset.supplier ?? "—"}</Field>
              <Field label="Purchased">{formatDate(asset.purchase_date)}</Field>
              <Field label="Purchase cost">
                {formatMoney(asset.purchase_cost, asset.currency_code)}
              </Field>
              <Field label="Warranty expires">
                {formatDate(asset.warranty_expires_on)}
              </Field>
              {asset.description ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <Field label="Description">{asset.description}</Field>
                </div>
              ) : null}
              {asset.notes ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <Field label="Notes">{asset.notes}</Field>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        {/* Assignment history */}
        <Card>
          <CardHeader>
            <CardTitle>Assignment history</CardTitle>
            <CardDescription>
              Everybody who has held this item, and the condition it came back in
              each time. That condition is copied onto the asset, so it is what the
              next person is handed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {assignmentRows.length === 0 ? (
              <EmptyState
                title="Never issued"
                description="This item has not been handed to anybody since it was registered."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Held by</TableHead>
                        <TableHead>Issued</TableHead>
                        <TableHead>Back in</TableHead>
                        <TableHead>Out in</TableHead>
                        <TableHead>Back in condition</TableHead>
                        <TableHead>Confirmed</TableHead>
                        <TableHead>Outcome</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {assignmentRows.map((assignment) => {
                        const outcome = assignmentStatusStyle(assignment.status);
                        return (
                          <TableRow key={assignment.id}>
                            <TableCell className="font-medium">
                              {employeeName(assignment.employee_id)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(assignment.issued_on)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {assignment.returned_on
                                ? formatDate(assignment.returned_on)
                                : "Still out"}
                            </TableCell>
                            <TableCell>
                              {conditionStyle(assignment.condition_on_issue).label}
                            </TableCell>
                            <TableCell>
                              {assignment.condition_on_return
                                ? conditionStyle(assignment.condition_on_return).label
                                : "—"}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {assignment.acknowledged_at ? (
                                formatDateTime(assignment.acknowledged_at)
                              ) : (
                                <span className="italic">Not confirmed</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={outcome.variant}
                                className={outcome.className}
                              >
                                {outcome.label}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {assignmentRows.map((assignment) => {
                    const outcome = assignmentStatusStyle(assignment.status);
                    return (
                      <div key={assignment.id} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">
                            {employeeName(assignment.employee_id)}
                          </span>
                          <Badge
                            variant={outcome.variant}
                            className={outcome.className}
                          >
                            {outcome.label}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {formatDate(assignment.issued_on)} —{" "}
                          {assignment.returned_on
                            ? formatDate(assignment.returned_on)
                            : "still out"}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Out in {conditionStyle(assignment.condition_on_issue).label}
                          {assignment.condition_on_return
                            ? `, back in ${conditionStyle(assignment.condition_on_return).label}`
                            : ""}
                          {assignment.acknowledged_at
                            ? ` · confirmed ${formatDateTime(assignment.acknowledged_at)}`
                            : " · never confirmed by the holder"}
                        </p>
                        {assignment.return_note ? (
                          <p className="mt-1 text-sm">{assignment.return_note}</p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {past.length === 0 ? null : (
                  <p className="mt-3 text-xs text-muted-foreground">
                    {plural(past.length, "closed assignment")} in the history above.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Incidents */}
        <Card>
          <CardHeader>
            <CardTitle>Loss, theft and damage</CardTitle>
            <CardDescription>
              Recording what happened and deciding whether anybody pays for it are
              two separate acts. An incident stays undecided until somebody with the
              write-off permission decides it, with a reason.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {incidentRows.length === 0 ? (
              <EmptyState
                title="Nothing has gone wrong"
                description="No loss, theft, damage or malfunction has been recorded against this item."
              />
            ) : (
              <div className="grid gap-3">
                {undecidedIncidents.length > 0 ? (
                  <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    {plural(undecidedIncidents.length, "incident")} awaiting a
                    decision about cost. Until then, nobody has been asked to pay
                    anything.
                  </p>
                ) : null}
                {incidentRows.map((incident) => {
                  const type = incidentTypeStyle(incident.incident_type);
                  const state = incidentStatusStyle(incident.status);
                  const recovery = recoveryDecisionStyle(incident.recovery_decision);
                  return (
                    <div key={incident.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={type.variant} className={type.className}>
                          {type.label}
                        </Badge>
                        <Badge variant={state.variant} className={state.className}>
                          {state.label}
                        </Badge>
                        <Badge
                          variant={recovery.variant}
                          className={recovery.className}
                        >
                          {recovery.label}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                          {formatDate(incident.occurred_on)}
                          {incident.employee_id
                            ? ` · held by ${employeeName(incident.employee_id)}`
                            : ""}
                        </span>
                        {incident.recovery_decision === "undecided" && canWriteOff ? (
                          <span className="ml-auto">
                            <RecoveryDecisionDialog
                              incidentId={incident.id}
                              assetLabel={assetLabel}
                              estimatedCost={incident.estimated_cost}
                              currency={incident.currency_code}
                            />
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-2 text-sm">{incident.description}</p>
                      {incident.employee_statement ? (
                        <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                          <span className="block text-xs uppercase text-muted-foreground">
                            The employee&rsquo;s own account
                          </span>
                          {incident.employee_statement}
                        </p>
                      ) : null}
                      <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-3">
                        <Field label="Estimated cost">
                          {formatMoney(
                            incident.estimated_cost,
                            incident.currency_code ?? currency,
                          )}
                        </Field>
                        <Field label="Amount recovered">
                          {incident.recovery_decision === "undecided"
                            ? "Not decided"
                            : formatMoney(
                                incident.recovery_amount,
                                incident.currency_code ?? currency,
                              )}
                        </Field>
                        <Field label="Decided by">
                          {incident.decided_by
                            ? `${
                                actorNameById.get(incident.decided_by) ??
                                "Unknown user"
                              }${
                                incident.decided_at
                                  ? ` · ${formatDateTime(incident.decided_at)}`
                                  : ""
                              }`
                            : "Nobody yet"}
                        </Field>
                      </dl>
                      {incident.recovery_reason ? (
                        <p className="mt-2 text-sm">
                          <span className="text-muted-foreground">Reasoning: </span>
                          {incident.recovery_reason}
                        </p>
                      ) : null}
                      {incident.police_reference ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Police reference {incident.police_reference}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Registered as {titleise(asset.condition)} condition. Any change of holder,
        condition or status on this page is recorded against the person who made it.
      </p>
    </div>
  );
}
