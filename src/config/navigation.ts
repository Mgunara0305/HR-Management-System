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
  | "settings"
  | "people"
  | "id-card"
  | "network"
  | "inbox"
  | "upload"
  | "user-circle"
  | "team"
  | "palm"
  | "clock"
  | "clipboard-check"
  | "chart"
  | "wallet"
  | "receipt"
  | "coins"
  | "user-search"
  | "target"
  | "graduation-cap"
  | "scale"
  | "shield"
  | "book"
  | "box"
  | "wallet-cards"
  | "life-buoy"
  | "megaphone"
  | "door-open"
  | "file-signature"
  | "search"
  | "download"
  | "sparkles";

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
    title: "People",
    items: [
      {
        title: "Employees",
        href: "/employees",
        icon: "people",
        permission: PERMISSIONS.EMPLOYEES_READ,
      },
      {
        title: "Organisation chart",
        href: "/employees/org-chart",
        icon: "network",
        permission: PERMISSIONS.EMPLOYEES_READ,
      },
      {
        title: "Change requests",
        href: "/employees/change-requests",
        icon: "inbox",
        permission: PERMISSIONS.EMPLOYEES_APPROVE_CHANGES,
      },
      {
        title: "Imports",
        href: "/employees/imports",
        icon: "upload",
        permission: PERMISSIONS.EMPLOYEES_IMPORT,
      },
    ],
  },
  {
    title: "Time & leave",
    items: [
      { title: "My leave", href: "/leave", icon: "palm" },
      { title: "My attendance", href: "/attendance", icon: "clock" },
      { title: "Leave calendar", href: "/leave/calendar", icon: "calendar" },
      {
        title: "Approvals",
        href: "/approvals",
        icon: "clipboard-check",
        permission: PERMISSIONS.LEAVE_APPROVE,
      },
      {
        title: "Leave administration",
        href: "/leave/admin",
        icon: "layers",
        permission: PERMISSIONS.LEAVE_ADMIN,
      },
      {
        title: "Attendance administration",
        href: "/attendance/admin",
        icon: "scroll",
        permission: PERMISSIONS.ATTENDANCE_ADMIN,
      },
      {
        title: "Rosters & shifts",
        href: "/attendance/rosters",
        icon: "calendar",
        permission: PERMISSIONS.ROSTERS_MANAGE,
      },
      {
        title: "Time reports",
        href: "/reports/time",
        icon: "chart",
        permission: PERMISSIONS.REPORTS_READ,
      },
    ],
  },
  {
    title: "Payroll",
    items: [
      {
        title: "Payroll runs",
        href: "/payroll",
        icon: "wallet",
        permission: PERMISSIONS.PAYROLL_READ,
      },
      {
        title: "Payroll configuration",
        href: "/payroll/configuration",
        icon: "coins",
        permission: PERMISSIONS.PAYROLL_CONFIGURE,
      },
      {
        title: "Loans & advances",
        href: "/payroll/loans",
        icon: "coins",
        permission: PERMISSIONS.LOANS_READ,
      },
    ],
  },
  {
    title: "Talent",
    items: [
      {
        title: "Recruitment",
        href: "/recruitment",
        icon: "user-search",
        permission: PERMISSIONS.RECRUITMENT_READ,
      },
      {
        // Deliberately its own entry rather than a tab inside recruitment.
        // Destroying personal data should not be somewhere you arrive by
        // accident while doing something else.
        title: "Candidate retention",
        href: "/recruitment/retention",
        icon: "shield",
        permission: PERMISSIONS.RECRUITMENT_MANAGE,
      },
      {
        title: "Onboarding",
        href: "/onboarding",
        icon: "clipboard-check",
        permission: PERMISSIONS.ONBOARDING_READ,
      },
      {
        title: "Performance",
        href: "/performance",
        icon: "target",
        permission: PERMISSIONS.PERFORMANCE_READ,
      },
      {
        title: "Training & skills",
        href: "/training",
        icon: "graduation-cap",
        permission: PERMISSIONS.TRAINING_READ,
      },
      {
        title: "Succession",
        href: "/succession",
        icon: "network",
        permission: PERMISSIONS.SUCCESSION_READ,
      },
    ],
  },
  {
    title: "Relations & safety",
    items: [
      {
        title: "Policies",
        href: "/policies",
        icon: "book",
        permission: PERMISSIONS.POLICIES_READ,
      },
      {
        title: "Disciplinary",
        href: "/relations/discipline",
        icon: "scale",
        permission: PERMISSIONS.DISCIPLINE_READ,
      },
      {
        title: "Grievances",
        href: "/relations/grievances",
        icon: "inbox",
        permission: PERMISSIONS.GRIEVANCES_HANDLE,
      },
      {
        title: "Whistleblowing",
        href: "/relations/whistleblowing",
        icon: "shield",
        permission: PERMISSIONS.WHISTLEBLOWING_HANDLE,
      },
      {
        title: "Health & safety",
        href: "/safety",
        icon: "shield",
        permission: PERMISSIONS.SAFETY_READ,
      },
      {
        // Supervisors and line managers hold safety.inspect without
        // safety.read, so the hub above is invisible to exactly the people
        // this permission exists for. They get their own entry.
        title: "Safety inspections",
        href: "/safety/inspections",
        icon: "clipboard-check",
        permission: PERMISSIONS.SAFETY_INSPECT,
      },
      {
        title: "Report a safety concern",
        href: "/safety/report",
        icon: "shield",
        permission: PERMISSIONS.SAFETY_REPORT,
      },
    ],
  },
  {
    title: "Operations",
    items: [
      {
        title: "Assets",
        href: "/assets",
        icon: "box",
        permission: PERMISSIONS.ASSETS_READ,
      },
      {
        title: "Expenses",
        href: "/expenses",
        icon: "wallet-cards",
        permission: PERMISSIONS.EXPENSES_READ,
      },
      {
        title: "HR helpdesk",
        href: "/helpdesk",
        icon: "life-buoy",
        permission: PERMISSIONS.HELPDESK_HANDLE,
      },
      {
        title: "Engagement",
        href: "/engagement",
        icon: "megaphone",
        permission: PERMISSIONS.ENGAGEMENT_MANAGE,
      },
      {
        title: "Offboarding",
        href: "/offboarding",
        icon: "door-open",
        permission: PERMISSIONS.OFFBOARDING_READ,
      },
      {
        title: "Letters",
        href: "/letters",
        icon: "file-signature",
        permission: PERMISSIONS.LETTERS_GENERATE,
      },
    ],
  },
  {
    title: "Self-service",
    items: [
      { title: "My profile", href: "/my/profile", icon: "user-circle" },
      { title: "My team", href: "/my/team", icon: "team" },
      { title: "My payslips", href: "/my/payslips", icon: "receipt" },
      { title: "My performance", href: "/my/performance", icon: "target" },
      { title: "My training", href: "/my/training", icon: "graduation-cap" },
      { title: "My policies", href: "/my/policies", icon: "book" },
      { title: "Raise a concern", href: "/my/concerns", icon: "shield" },
      { title: "My assets", href: "/my/assets", icon: "box" },
      { title: "My expenses", href: "/my/expenses", icon: "wallet-cards" },
      { title: "My requests", href: "/my/requests", icon: "life-buoy" },
      { title: "Surveys & ideas", href: "/my/engagement", icon: "megaphone" },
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
    title: "Insights",
    items: [
      {
        title: "Reports",
        href: "/reports",
        icon: "chart",
        permission: PERMISSIONS.REPORTS_READ,
      },
      {
        // Your own exports, never anybody else's — the policy on
        // report_export_jobs restricts the list to the person who asked.
        title: "Your exports",
        href: "/reports/exports",
        icon: "download",
        permission: PERMISSIONS.REPORTS_READ,
      },
      {
        title: "Search",
        href: "/search",
        icon: "search",
        // No permission: search returns only what the caller's policies
        // already admit, so gating the entry point would add nothing.
      },
      {
        title: "Assistant",
        href: "/assistant",
        icon: "sparkles",
        permission: PERMISSIONS.AI_QUERY,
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
