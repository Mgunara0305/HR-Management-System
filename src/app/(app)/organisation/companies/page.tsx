import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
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
  ArchiveCompanyButton,
  CreateCompanyDialog,
  CreateOrganisationDialog,
  EditCompanyDialog,
} from "./company-forms";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  const ctx = await requirePermission(PERMISSIONS.ORGANISATION_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.ORGANISATION_MANAGE);
  const supabase = await getServerSupabase();

  const [{ data: organisations }, { data: companies }] = await Promise.all([
    supabase.from("organisations").select("*").eq("is_archived", false),
    supabase.from("companies").select("*").order("name"),
  ]);

  const organisation = organisations?.[0] ?? null;

  return (
    <div>
      <PageHeader
        title="Companies"
        description={
          organisation
            ? `Group: ${organisation.name}`
            : "Subsidiaries and operating companies in the group."
        }
      >
        {canManage && !organisation ? <CreateOrganisationDialog /> : null}
        {canManage && organisation ? (
          <CreateCompanyDialog organisationId={organisation.id} />
        ) : null}
      </PageHeader>

      {!organisation ? (
        <EmptyState
          title="No group organisation yet"
          description={
            canManage
              ? "Create the group organisation first; companies are added under it."
              : "The group organisation has not been set up yet. Contact your administrator."
          }
        />
      ) : !companies || companies.length === 0 ? (
        <EmptyState
          title="No companies yet"
          description={
            canManage
              ? "Add the first company to start building the organisation structure."
              : "No companies are visible to your account."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Timezone</TableHead>
                <TableHead>Status</TableHead>
                {canManage ? (
                  <TableHead className="w-24 text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell className="font-mono text-xs">
                    {company.code}
                  </TableCell>
                  <TableCell className="font-medium">{company.name}</TableCell>
                  <TableCell>{company.default_currency_code}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {company.timezone}
                  </TableCell>
                  <TableCell>
                    {company.is_archived ? (
                      <Badge variant="secondary">Archived</Badge>
                    ) : (
                      <Badge>Active</Badge>
                    )}
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <EditCompanyDialog company={company} />
                        <ArchiveCompanyButton company={company} />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
