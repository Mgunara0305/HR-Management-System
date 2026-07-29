import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, PackageSearch } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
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
  ASSET_STATUS_ORDER,
  assetStatusStyle,
  conditionStyle,
  daysUntil,
  formatDate,
  plural,
  todayIso,
} from "./format";
import {
  AssetCategoryDialog,
  AssetDialog,
  IssueAssetDialog,
  type Option,
} from "./asset-forms";

export const metadata: Metadata = { title: "Assets" };

const DESCRIPTION =
  "Every item the company has registered, who is holding it, and what is overdue for return.";

type AssignmentRow = Tables<"asset_assignments">;

/** Where an asset sits in the register listing: held first, problems last. */
function statusRank(status: string): number {
  const index = ASSET_STATUS_ORDER.indexOf(
    status as (typeof ASSET_STATUS_ORDER)[number],
  );
  return index === -1 ? ASSET_STATUS_ORDER.length : index;
}

/**
 * The asset register.
 *
 * The holder column comes from the live assignment rather than from anything
 * stored on the asset: `app.sync_asset_status` keeps the asset's own status in
 * step with whether somebody has it, and reading the assignment is the only way
 * to say who that somebody is.
 */
export default async function AssetsPage() {
  const ctx = await requirePermission(PERMISSIONS.ASSETS_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Assets" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.ASSETS_MANAGE);
  const canAssign = ctx.permissions.has(PERMISSIONS.ASSETS_ASSIGN);
  const supabase = await getServerSupabase();
  const today = todayIso();

  const [
    { data: assets },
    { data: categories },
    { data: assignments },
    { data: employees },
    { data: branches },
    { data: departments },
  ] = await Promise.all([
    supabase
      .from("assets")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("asset_tag")
      .limit(1000),
    supabase
      .from("asset_categories")
      .select("*")
      .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
      .order("code")
      .limit(300),
    // Only live assignments: the register answers "who has it now".
    supabase
      .from("asset_assignments")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("status", "issued")
      .limit(2000),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .limit(2000),
    supabase
      .from("branches")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
  ]);

  const assetRows = assets ?? [];
  const categoryRows = categories ?? [];
  const employeeRows = employees ?? [];
  const liveAssignments = assignments ?? [];

  const categoryNameById = new Map(
    categoryRows.map((category) => [category.id, category.name]),
  );
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const liveByAssetId = new Map<string, AssignmentRow>(
    liveAssignments.map((assignment) => [assignment.asset_id, assignment]),
  );

  const overdue = liveAssignments.filter(
    (assignment) =>
      assignment.expected_return_date !== null &&
      assignment.expected_return_date < today,
  );
  const overdueAssetIds = new Set(overdue.map((assignment) => assignment.asset_id));
  const unacknowledged = liveAssignments.filter(
    (assignment) => assignment.acknowledged_at === null,
  );

  const sortedAssets = [...assetRows].sort((a, b) => {
    const byOverdue =
      Number(overdueAssetIds.has(b.id)) - Number(overdueAssetIds.has(a.id));
    if (byOverdue !== 0) return byOverdue;
    const byStatus = statusRank(a.status) - statusRank(b.status);
    if (byStatus !== 0) return byStatus;
    return a.asset_tag.localeCompare(b.asset_tag);
  });

  const categoryOptions: Option[] = categoryRows
    .filter((category) => !category.is_archived)
    .map((category) => ({ id: category.id, label: `${category.code} — ${category.name}` }));
  const employeeOptions: Option[] = employeeRows.map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));
  const availableAssetOptions: Option[] = assetRows
    .filter((asset) => asset.status === "available")
    .map((asset) => ({ id: asset.id, label: `${asset.asset_tag} — ${asset.name}` }));
  const branchOptions: Option[] = (branches ?? []).map((branch) => ({
    id: branch.id,
    label: branch.name,
  }));
  const departmentOptions: Option[] = (departments ?? []).map((department) => ({
    id: department.id,
    label: department.name,
  }));

  const holderFor = (assetId: string): string | null => {
    const assignment = liveByAssetId.get(assetId);
    if (!assignment) return null;
    return employeeNameById.get(assignment.employee_id) ?? "Someone outside your view";
  };

  return (
    <div>
      <PageHeader
        title="Assets"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        {canAssign || canManage ? (
          <IssueAssetDialog
            employees={employeeOptions}
            assets={availableAssetOptions}
          />
        ) : null}
        {canManage ? (
          <>
            <AssetDialog
              companyId={activeCompany.id}
              categories={categoryOptions}
              branches={branchOptions}
              departments={departmentOptions}
              defaultCurrency={activeCompany.default_currency_code}
            />
            <AssetCategoryDialog companyId={activeCompany.id} />
          </>
        ) : null}
      </PageHeader>

      {overdue.length > 0 ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(overdue.length, "item")} passed the date they were due back and
            are still recorded as held. Chase the item, not the person: a date can
            be wrong as easily as a holder can be late.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Register</CardTitle>
            <CardDescription>
              {plural(assetRows.length, "asset")} registered,{" "}
              {plural(liveAssignments.length, "item")} on issue,{" "}
              {unacknowledged.length === 0
                ? "all of them confirmed by the person holding them"
                : `${unacknowledged.length} of those not yet confirmed by the holder`}
              . An item is available or issued because of its live assignment, never
              because somebody typed a status.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sortedAssets.length === 0 ? (
              <EmptyState
                title="Nothing registered"
                description={
                  canManage
                    ? "Register the first item to start the asset register. Categories decide whether items of that kind have to come back."
                    : "No assets have been registered for this company."
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tag</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Condition</TableHead>
                        <TableHead>Held by</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedAssets.map((asset) => {
                        const status = assetStatusStyle(asset.status);
                        const condition = conditionStyle(asset.condition);
                        const assignment = liveByAssetId.get(asset.id);
                        const days = daysUntil(assignment?.expected_return_date);
                        const late = days !== null && days < 0;
                        return (
                          <TableRow
                            key={asset.id}
                            className={late ? "bg-destructive/10" : undefined}
                          >
                            <TableCell className="font-mono text-xs">
                              <Link
                                href={`/assets/${asset.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {asset.asset_tag}
                              </Link>
                            </TableCell>
                            <TableCell className="max-w-xs">
                              <span className="font-medium">{asset.name}</span>
                              {asset.serial_number ? (
                                <span className="block truncate font-mono text-xs text-muted-foreground">
                                  {asset.serial_number}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {categoryNameById.get(asset.category_id) ??
                                "Uncategorised"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={status.variant}
                                className={status.className}
                              >
                                {status.label}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={condition.variant}
                                className={condition.className}
                              >
                                {condition.label}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {assignment ? (
                                <>
                                  <span>{holderFor(asset.id)}</span>
                                  <span
                                    className={
                                      late
                                        ? "block text-xs font-medium text-destructive"
                                        : "block text-xs text-muted-foreground"
                                    }
                                  >
                                    {assignment.expected_return_date === null
                                      ? "No return date set"
                                      : late
                                        ? `Due back ${formatDate(
                                            assignment.expected_return_date,
                                          )} — ${plural(Math.abs(days ?? 0), "day")} overdue`
                                        : `Due back ${formatDate(
                                            assignment.expected_return_date,
                                          )}`}
                                  </span>
                                  {assignment.acknowledged_at === null ? (
                                    <span className="block text-xs text-muted-foreground italic">
                                      Not yet confirmed by the holder
                                    </span>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-muted-foreground">
                                  Nobody
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/assets/${asset.id}`}>Open</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {sortedAssets.map((asset) => {
                    const status = assetStatusStyle(asset.status);
                    const assignment = liveByAssetId.get(asset.id);
                    const days = daysUntil(assignment?.expected_return_date);
                    const late = days !== null && days < 0;
                    return (
                      <Link
                        key={asset.id}
                        href={`/assets/${asset.id}`}
                        className={`rounded-lg border p-3 transition-colors hover:bg-muted/40 ${
                          late ? "border-destructive/40 bg-destructive/5" : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{asset.name}</span>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </div>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          {asset.asset_tag}
                          {" · "}
                          {categoryNameById.get(asset.category_id) ?? "Uncategorised"}
                        </p>
                        <p className="mt-1 text-sm">
                          {assignment
                            ? `Held by ${holderFor(asset.id)}`
                            : "Not held by anybody"}
                        </p>
                        {assignment && assignment.expected_return_date !== null ? (
                          <p
                            className={
                              late
                                ? "mt-1 text-xs font-medium text-destructive"
                                : "mt-1 text-xs text-muted-foreground"
                            }
                          >
                            Due back {formatDate(assignment.expected_return_date)}
                            {late
                              ? ` — ${plural(Math.abs(days ?? 0), "day")} overdue`
                              : ""}
                          </p>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <PackageSearch className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Figures on this page are as at {formatDate(today)}. An item shows as held
          only while its assignment is live, so recording a return is what frees it
          for reissue.
        </span>
      </p>
    </div>
  );
}
