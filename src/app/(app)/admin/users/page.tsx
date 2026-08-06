import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type {
  CompanyRow,
  RoleRow,
  UserCompanyScopeRow,
  UserRoleRow,
} from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/data/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  AssignRoleDialog,
  InviteUserDialog,
  ManageAccessDialog,
  ToggleActiveDialog,
  type AssignedRoleItem,
  type ScopeItem,
} from "./user-forms";

export const metadata: Metadata = { title: "Users & access" };

function roleLabel(
  userRole: UserRoleRow,
  rolesById: Map<string, RoleRow>,
  companiesById: Map<string, CompanyRow>,
): string {
  const roleName = rolesById.get(userRole.role_id)?.name ?? "Unknown role";
  const companyCode = userRole.company_id
    ? (companiesById.get(userRole.company_id)?.code ?? "Unknown")
    : "Group";
  return `${roleName} · ${companyCode}`;
}

function formatLastLogin(value: string | null): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function UsersPage() {
  const ctx = await requirePermission(PERMISSIONS.USERS_READ);
  const canManage = ctx.permissions.has(PERMISSIONS.USERS_MANAGE);
  const supabase = await getServerSupabase();

  const [
    { data: profiles },
    { data: userRoles },
    { data: roles },
    { data: scopes },
    { data: companies },
  ] = await Promise.all([
    supabase.from("profiles").select("*").order("full_name"),
    supabase.from("user_roles").select("*"),
    supabase.from("roles").select("*").order("name"),
    supabase.from("user_company_scopes").select("*"),
    supabase.from("companies").select("*").eq("is_archived", false).order("name"),
  ]);

  const rolesById = new Map((roles ?? []).map((r) => [r.id, r]));
  const companiesById = new Map((companies ?? []).map((c) => [c.id, c]));

  const rolesByUser = new Map<string, UserRoleRow[]>();
  for (const ur of userRoles ?? []) {
    const list = rolesByUser.get(ur.user_id);
    if (list) list.push(ur);
    else rolesByUser.set(ur.user_id, [ur]);
  }
  const scopesByUser = new Map<string, UserCompanyScopeRow[]>();
  for (const scope of scopes ?? []) {
    const list = scopesByUser.get(scope.user_id);
    if (list) list.push(scope);
    else scopesByUser.set(scope.user_id, [scope]);
  }

  const roleOptions = (roles ?? []).map((r) => ({ id: r.id, name: r.name }));
  const companyOptions = (companies ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
  }));

  // Derived once per row rather than inside each cell. The old markup built
  // these in the map body, which a column list has no equivalent of — done
  // per cell they would be recomputed six times a row.
  const userRows = (profiles ?? []).map((profile) => {
    const assigned = rolesByUser.get(profile.id) ?? [];
    const userScopes = scopesByUser.get(profile.id) ?? [];
    return {
      profile,
      assignedItems: assigned.map((ur) => ({
        id: ur.id,
        label: roleLabel(ur, rolesById, companiesById),
      })) satisfies AssignedRoleItem[],
      scopeItems: userScopes.map((scope) => ({
        id: scope.id,
        label: companiesById.get(scope.company_id)?.code ?? "Unknown",
      })) satisfies ScopeItem[],
      summary: {
        id: profile.id,
        fullName: profile.full_name || profile.email,
        isActive: profile.is_active,
      },
    };
  });
  type UserRow = (typeof userRows)[number];

  return (
    <div>
      <PageHeader
        title="Users & access"
        description="Accounts, role assignments, and company scopes."
      >
        {canManage ? (
          <InviteUserDialog roles={roleOptions} companies={companyOptions} />
        ) : null}
      </PageHeader>

      <DataTable
        columns={[
          {
            key: "name",
            header: "Name",
            hideLabelInCard: true,
            cell: (u) => (
              <span className="font-medium">{u.profile.full_name || "—"}</span>
            ),
          },
          {
            key: "email",
            header: "Email",
            cell: (u) => (
              <span className="break-all text-muted-foreground">
                {u.profile.email}
              </span>
            ),
          },
          {
            key: "roles",
            header: "Roles",
            cell: (u) =>
              u.assignedItems.length === 0 ? (
                <span className="text-sm text-muted-foreground">No roles</span>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {u.assignedItems.map((item) => (
                    <Badge key={item.id} variant="secondary">
                      {item.label}
                    </Badge>
                  ))}
                </div>
              ),
          },
          {
            key: "scopes",
            header: "Company scopes",
            hideOnMobile: true,
            cell: (u) =>
              u.scopeItems.length === 0 ? (
                <span className="text-sm text-muted-foreground">—</span>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {u.scopeItems.map((item) => (
                    <Badge key={item.id} variant="outline">
                      {item.label}
                    </Badge>
                  ))}
                </div>
              ),
          },
          {
            key: "status",
            header: "Status",
            // Deactivated is not a failure of the account — somebody turned it
            // off deliberately — so it reads neutral rather than destructive.
            cell: (u) => (
              <StatusBadge
                status={u.profile.is_active ? "active" : "inactive"}
                label={u.profile.is_active ? "Active" : "Deactivated"}
              />
            ),
          },
          {
            key: "last_login",
            header: "Last login",
            hideOnMobile: true,
            cell: (u) => (
              <span className="text-muted-foreground">
                {formatLastLogin(u.profile.last_login_at)}
              </span>
            ),
          },
          ...(canManage
            ? [
                {
                  key: "actions",
                  header: "Actions",
                  align: "right" as const,
                  hideLabelInCard: true,
                  cell: (u: UserRow) => (
                    <div className="flex justify-end gap-1">
                      <AssignRoleDialog
                        user={u.summary}
                        roles={roleOptions}
                        companies={companyOptions}
                      />
                      <ManageAccessDialog
                        user={u.summary}
                        assignedRoles={u.assignedItems}
                        scopes={u.scopeItems}
                        companies={companyOptions}
                      />
                      {/* No self-deactivation: locking yourself out of the
                          console you administer is not a recoverable mistake. */}
                      {u.profile.id !== ctx.userId ? (
                        <ToggleActiveDialog user={u.summary} />
                      ) : null}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
        rows={userRows}
        rowKey={(u) => u.profile.id}
        params={{
          page: 1,
          pageSize: Math.max(userRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/admin/users"
        total={userRows.length}
        caption="User accounts and their access"
        emptyTitle="No users yet"
        emptyDescription={
          canManage
            ? "Invite the first user to give them access to the system."
            : "No user accounts are visible to your account."
        }
      />
    </div>
  );
}
