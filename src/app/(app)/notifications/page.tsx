import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { MarkAllReadButton, NotificationItem } from "./notification-list";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: notifications } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(100);

  const unread = (notifications ?? []).filter((n) => !n.is_read).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description={
          unread > 0
            ? `${unread} unread notification${unread === 1 ? "" : "s"}.`
            : "You are all caught up."
        }
      >
        <MarkAllReadButton disabled={unread === 0} />
      </PageHeader>

      {!notifications || notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Approvals, reminders, and system alerts will appear here as modules come online."
        />
      ) : (
        <div className="grid gap-2">
          {notifications.map((notification) => (
            <NotificationItem key={notification.id} notification={notification} />
          ))}
        </div>
      )}
    </div>
  );
}
