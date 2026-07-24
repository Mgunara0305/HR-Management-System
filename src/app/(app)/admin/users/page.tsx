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

      {!profiles || profiles.length === 0 ? (
        <EmptyState
          title="No users yet"
          description={
            canManage
              ? "Invite the first user to give them access to the system."
              : "No user accounts are visible to your account."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Company scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last login</TableHead>
                {canManage ? (
                  <TableHead className="w-32 text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((profile) => {
                const assigned = rolesByUser.get(profile.id) ?? [];
                const userScopes = scopesByUser.get(profile.id) ?? [];
                const assignedItems: AssignedRoleItem[] = assigned.map(
                  (ur) => ({
                    id: ur.id,
                    label: roleLabel(ur, rolesById, companiesById),
                  }),
                );
                const scopeItems: ScopeItem[] = userScopes.map((scope) => ({
                  id: scope.id,
                  label:
                    companiesById.get(scope.company_id)?.code ?? "Unknown",
                }));
                const summary = {
                  id: profile.id,
                  fullName: profile.full_name || profile.email,
                  isActive: profile.is_active,
                };

                return (
                  <TableRow key={profile.id}>
                    <TableCell className="font-medium">
                      {profile.full_name || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {profile.email}
                    </TableCell>
                    <TableCell>
                      {assignedItems.length === 0 ? (
                        <span className="text-sm text-muted-foreground">
                          No roles
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {assignedItems.map((item) => (
                            <Badge key={item.id} variant="secondary">
                              {item.label}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {scopeItems.length === 0 ? (
                        <span className="text-sm text-muted-foreground">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {scopeItems.map((item) => (
                            <Badge key={item.id} variant="outline">
                              {item.label}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {profile.is_active ? (
                        <Badge>Active</Badge>
                      ) : (
                        <Badge variant="destructive">Deactivated</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatLastLogin(profile.last_login_at)}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <AssignRoleDialog
                            user={summary}
                            roles={roleOptions}
                            companies={companyOptions}
                          />
                          <ManageAccessDialog
                            user={summary}
                            assignedRoles={assignedItems}
                            scopes={scopeItems}
                            companies={companyOptions}
                          />
                          {profile.id !== ctx.userId ? (
                            <ToggleActiveDialog user={summary} />
                          ) : null}
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
