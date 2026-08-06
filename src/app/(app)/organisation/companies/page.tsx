import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/data/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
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
  const rows = companies ?? [];
  type Company = (typeof rows)[number];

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
      ) : (
        <DataTable
          columns={[
            {
              key: "code",
              header: "Code",
              cell: (c) => <span className="font-mono text-xs">{c.code}</span>,
            },
            {
              key: "name",
              header: "Name",
              hideLabelInCard: true,
              cell: (c) => <span className="font-medium">{c.name}</span>,
            },
            {
              key: "currency",
              header: "Currency",
              cell: (c) => c.default_currency_code,
            },
            {
              key: "timezone",
              header: "Timezone",
              hideOnMobile: true,
              cell: (c) => (
                <span className="text-muted-foreground">{c.timezone}</span>
              ),
            },
            {
              key: "status",
              header: "Status",
              // Archived is a state, not a failure — StatusBadge maps it to
              // neutral, where the old pair of bare badges said nothing at all.
              cell: (c) => (
                <StatusBadge status={c.is_archived ? "archived" : "active"} />
              ),
            },
            // A column list filters where a JSX tree needed a ternary at both
            // the header and every cell, which is how the two drift apart.
            ...(canManage
              ? [
                  {
                    key: "actions",
                    header: "Actions",
                    align: "right" as const,
                    hideLabelInCard: true,
                    cell: (c: Company) => (
                      <div className="flex justify-end gap-1">
                        <EditCompanyDialog company={c} />
                        <ArchiveCompanyButton company={c} />
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
          rows={rows}
          rowKey={(c) => c.id}
          // This list is every company in the group — a handful, never paged.
          params={{
            page: 1,
            pageSize: Math.max(rows.length, 1),
            query: "",
            sort: null,
            direction: "asc",
          }}
          searchParams={undefined}
          pathname="/organisation/companies"
          total={rows.length}
          caption="Companies in the organisation"
          emptyTitle="No companies yet"
          emptyDescription={
            canManage
              ? "Add the first company to start building the organisation structure."
              : "No companies are visible to your account."
          }
        />
      )}
    </div>
  );
}
