/** Notification categories users can tune per channel. */
export const NOTIFICATION_CATEGORIES = [
  "approvals",
  "leave",
  "attendance",
  "payroll",
  "documents",
  "announcements",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> =
  {
    approvals: "Approvals and workflow requests",
    leave: "Leave",
    attendance: "Attendance",
    payroll: "Payroll and payslips",
    documents: "Documents and expiries",
    announcements: "Announcements",
  };
