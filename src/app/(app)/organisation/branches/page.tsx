import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { Badge } from "@/components/ui/badge";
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
  ArchiveBranchButton,
  ArchiveLocationButton,
  CreateBranchDialog,
  CreateLocationDialog,
  EditBranchDialog,
  EditLocationDialog,
  type SelectOption,
} from "./branch-forms";

export const metadata: Metadata = { title: "Branches & locations" };

const KIND_LABELS: Record<string, string> = {
  office: "Office",
  worksite: "Worksite",
  warehouse: "Warehouse",
  retail: "Retail",
  remote: "Remote",
  other: "Other",
};

/** Keep the current (possibly archived) value selectable when editing. */
function withCurrent(
  options: SelectOption[],
  currentId: string | null,
  names: Map<string, string>,
): SelectOption[] {
  if (!currentId || options.some((o) => o.id === currentId)) return options;
  return [
    ...options,
    { id: currentId, name: `${names.get(currentId) ?? "Unknown"} (archived)` },
  ];
}

export default async function BranchesPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Branches & locations"
          description="Operating branches and physical locations of the active company."
        />
        <EmptyState
          title="No active company"
          description={
            canManage
              ? "Create or select a company first — branches and locations belong to a company."
              : "No company is visible to your account. Contact your administrator."
          }
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [{ data: branches }, { data: locations }] = await Promise.all([
    supabase
      .from("branches")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
    supabase
      .from("locations")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("name"),
  ]);

  const branchList = branches ?? [];
  const locationList = locations ?? [];
  const locationNames = new Map(locationList.map((l) => [l.id, l.name]));
  const locationOptions: SelectOption[] = locationList
    .filter((l) => !l.is_archived)
    .map((l) => ({ id: l.id, name: l.name }));

  return (
    <div>
      <PageHeader
        title="Branches & locations"
        description={`Operating branches and physical locations of ${activeCompany.name}.`}
      />

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Branches</CardTitle>
            <CardDescription>
              Operating branches, each optionally tied to a physical location.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <CreateBranchDialog
                  companyId={activeCompany.id}
                  locationOptions={locationOptions}
                />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {branchList.length === 0 ? (
              <EmptyState
                title="No branches yet"
                description={
                  canManage
                    ? "Add the first branch of this company."
                    : "No branches have been set up for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage ? (
                        <TableHead className="w-24 text-right">Actions</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {branchList.map((branch) => (
                      <TableRow key={branch.id}>
                        <TableCell className="font-mono text-xs">
                          {branch.code}
                        </TableCell>
                        <TableCell className="font-medium">
                          {branch.name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {branch.location_id
                            ? locationNames.get(branch.location_id) ?? "—"
                            : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {branch.phone ?? "—"}
                        </TableCell>
                        <TableCell>
                          {branch.is_archived ? (
                            <Badge variant="secondary">Archived</Badge>
                          ) : (
                            <Badge>Active</Badge>
                          )}
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <EditBranchDialog
                                branch={branch}
                                locationOptions={withCurrent(
                                  locationOptions,
                                  branch.location_id,
                                  locationNames,
                                )}
                              />
                              <ArchiveBranchButton branch={branch} />
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Locations</CardTitle>
            <CardDescription>
              Physical places of work: offices, worksites, warehouses, and more.
            </CardDescription>
            {canManage ? (
              <CardAction>
                <CreateLocationDialog companyId={activeCompany.id} />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {locationList.length === 0 ? (
              <EmptyState
                title="No locations yet"
                description={
                  canManage
                    ? "Add the first physical location of this company."
                    : "No locations have been set up for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage ? (
                        <TableHead className="w-24 text-right">Actions</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locationList.map((location) => (
                      <TableRow key={location.id}>
                        <TableCell className="font-mono text-xs">
                          {location.code}
                        </TableCell>
                        <TableCell className="font-medium">
                          {location.name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {KIND_LABELS[location.kind] ?? location.kind}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {location.city ?? "—"}
                        </TableCell>
                        <TableCell>
                          {location.is_archived ? (
                            <Badge variant="secondary">Archived</Badge>
                          ) : (
                            <Badge>Active</Badge>
                          )}
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <EditLocationDialog location={location} />
                              <ArchiveLocationButton location={location} />
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
