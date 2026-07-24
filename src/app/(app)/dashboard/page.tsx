import type { Metadata } from "next";
import Link from "next/link";
import {
  Bell,
  Building2,
  FolderTree,
  Landmark,
  UsersRound,
} from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * Phase 1 dashboard: live counts computed from the database for the active
 * company. Employee/leave/payroll widgets arrive with their phases so no
 * fake totals are ever shown.
 */
export default async function DashboardPage() {
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);
  const supabase = await getServerSupabase();

  const companyFilter = activeCompany?.id;

  const [branches, departments, users, notifications] = await Promise.all([
    companyFilter
      ? supabase
          .from("branches")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyFilter)
          .eq("is_archived", false)
      : Promise.resolve({ count: 0 }),
    companyFilter
      ? supabase
          .from("departments")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyFilter)
          .eq("is_archived", false)
      : Promise.resolve({ count: 0 }),
    ctx.permissions.has(PERMISSIONS.USERS_READ)
      ? supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true)
      : Promise.resolve({ count: null }),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.userId)
      .eq("is_read", false),
  ]);

  const cards = [
    {
      title: "Companies you can access",
      value: ctx.companies.length,
      icon: Building2,
      href: "/organisation/companies",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Branches",
      value: branches.count ?? 0,
      icon: Landmark,
      href: "/organisation/branches",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Departments",
      value: departments.count ?? 0,
      icon: FolderTree,
      href: "/organisation/departments",
      show: ctx.permissions.has(PERMISSIONS.ORGANISATION_READ),
    },
    {
      title: "Active users",
      value: users.count,
      icon: UsersRound,
      href: "/admin/users",
      show:
        ctx.permissions.has(PERMISSIONS.USERS_READ) && users.count !== null,
    },
    {
      title: "Unread notifications",
      value: notifications.count ?? 0,
      icon: Bell,
      href: "/notifications",
      show: true,
    },
  ].filter((c) => c.show);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{ctx.profile.full_name ? `, ${ctx.profile.full_name}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground">
          {activeCompany
            ? `Active company: ${activeCompany.name}`
            : "No company is assigned to your account yet. Contact your administrator."}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Link key={card.title} href={card.href} className="group">
            <Card className="transition-colors group-hover:border-primary/40">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {card.title}
                </CardTitle>
                <card.icon className="size-4 text-muted-foreground" aria-hidden />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-semibold tabular-nums">
                  {card.value}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Implementation status</CardTitle>
          <CardDescription>
            Phase 1 (foundation) is active: organisation structure, users and
            access, audit, notifications, and settings. Employee records,
            leave, attendance, and payroll dashboards activate as their phases
            are implemented — see checklists/PROJECT_STATUS.md in the
            repository for the authoritative status.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
