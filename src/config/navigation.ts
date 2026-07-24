import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Building2,
  FolderTree,
  Landmark,
  LayoutDashboard,
  Briefcase,
  CalendarDays,
  Layers,
  ScrollText,
  Settings,
  Users,
} from "lucide-react";

import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Item is shown only when the user holds this permission (undefined = everyone). */
  permission?: PermissionKey;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { title: "Notifications", href: "/notifications", icon: Bell },
    ],
  },
  {
    title: "Organisation",
    items: [
      {
        title: "Companies",
        href: "/organisation/companies",
        icon: Building2,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Branches",
        href: "/organisation/branches",
        icon: Landmark,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Departments",
        href: "/organisation/departments",
        icon: FolderTree,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Job grades",
        href: "/organisation/grades",
        icon: Layers,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Positions",
        href: "/organisation/positions",
        icon: Briefcase,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Calendars & holidays",
        href: "/organisation/calendars",
        icon: CalendarDays,
        permission: PERMISSIONS.ORGANISATION_READ,
      },
    ],
  },
  {
    title: "Administration",
    items: [
      {
        title: "Users & access",
        href: "/admin/users",
        icon: Users,
        permission: PERMISSIONS.USERS_READ,
      },
      {
        title: "Audit log",
        href: "/admin/audit",
        icon: ScrollText,
        permission: PERMISSIONS.AUDIT_READ,
      },
      {
        title: "Settings",
        href: "/settings",
        icon: Settings,
        permission: PERMISSIONS.SETTINGS_READ,
      },
    ],
  },
];

/** Filter navigation to the caller's permission set (server-side). */
export function filterNavSections(
  permissions: ReadonlySet<string>,
): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => !item.permission || permissions.has(item.permission),
    ),
  })).filter((section) => section.items.length > 0);
}
