import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";

/**
 * Icons are referenced by name so nav config can cross the server→client
 * boundary (React components cannot be serialised to client components).
 * The name→component map lives in src/components/shell/nav-icons.ts.
 */
export type NavIconName =
  | "dashboard"
  | "bell"
  | "building"
  | "landmark"
  | "folder-tree"
  | "layers"
  | "briefcase"
  | "calendar"
  | "users"
  | "scroll"
  | "settings";

export interface NavItem {
  title: string;
  href: string;
  icon: NavIconName;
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
      { title: "Dashboard", href: "/dashboard", icon: "dashboard" },
      { title: "Notifications", href: "/notifications", icon: "bell" },
    ],
  },
  {
    title: "Organisation",
    items: [
      {
        title: "Companies",
        href: "/organisation/companies",
        icon: "building",
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Branches",
        href: "/organisation/branches",
        icon: "landmark",
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Departments",
        href: "/organisation/departments",
        icon: "folder-tree",
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Job grades",
        href: "/organisation/grades",
        icon: "layers",
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Positions",
        href: "/organisation/positions",
        icon: "briefcase",
        permission: PERMISSIONS.ORGANISATION_READ,
      },
      {
        title: "Calendars & holidays",
        href: "/organisation/calendars",
        icon: "calendar",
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
        icon: "users",
        permission: PERMISSIONS.USERS_READ,
      },
      {
        title: "Audit log",
        href: "/admin/audit",
        icon: "scroll",
        permission: PERMISSIONS.AUDIT_READ,
      },
      {
        title: "Settings",
        href: "/settings",
        icon: "settings",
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
