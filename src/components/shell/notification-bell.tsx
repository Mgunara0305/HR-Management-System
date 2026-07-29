import Link from "next/link";
import { Bell } from "lucide-react";

import { getServerSupabase } from "@/lib/database/server";
import { Button } from "@/components/ui/button";

/**
 * Notification icon with live unread count (always rendered, including zero,
 * per the notification requirements).
 */
export async function NotificationBell() {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("unread_notification_count");
  const count = typeof data === "number" ? data : 0;

  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href="/notifications" aria-label={`Notifications, ${count} unread`}>
        <Bell className="size-5" aria-hidden />
        <span
          className={
            "absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold " +
            (count > 0
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground")
          }
        >
          {count > 99 ? "99+" : count}
        </span>
      </Link>
    </Button>
  );
}
