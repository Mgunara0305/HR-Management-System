"use client";

import Link from "next/link";
import { useTransition } from "react";
import { BellRing, Check, CheckCheck } from "lucide-react";
import { toast } from "sonner";

import type { NotificationRow } from "@/lib/database/types";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/shell/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A border accent only — the priority is also stated in words on the row. */
const PRIORITY_STYLES: Record<NotificationRow["priority"], string> = {
  low: "",
  normal: "",
  high: "border-[var(--status-warn)]/60",
  urgent: "border-destructive/60",
};

export function MarkAllReadButton({ disabled }: { disabled: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await markAllNotificationsReadAction();
          if (!result.ok) toast.error(result.message);
        })
      }
    >
      <CheckCheck className="size-4" aria-hidden />
      {pending ? "Marking…" : "Mark all as read"}
    </Button>
  );
}

export function NotificationItem({
  notification,
}: {
  notification: NotificationRow;
}) {
  const [pending, startTransition] = useTransition();

  const markRead = () => {
    if (notification.is_read) return;
    startTransition(async () => {
      const result = await markNotificationReadAction(notification.id);
      if (!result.ok) toast.error(result.message);
    });
  };

  const body = (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border p-4 transition-colors",
        notification.is_read ? "bg-background" : "bg-primary/5",
        PRIORITY_STYLES[notification.priority],
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
          notification.is_read
            ? "bg-muted text-muted-foreground"
            : "bg-primary/10 text-primary",
        )}
      >
        <BellRing className="size-4" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{notification.title}</p>
          {notification.priority === "high" ||
          notification.priority === "urgent" ? (
            <Badge
              variant={
                notification.priority === "urgent" ? "destructive" : "secondary"
              }
            >
              {notification.priority}
            </Badge>
          ) : null}
          {!notification.is_read ? (
            <span className="size-2 rounded-full bg-primary" aria-label="Unread" />
          ) : null}
        </div>
        {notification.body ? (
          <p className="mt-1 text-sm text-muted-foreground">{notification.body}</p>
        ) : null}
        <p className="mt-1 text-xs text-muted-foreground">
          {formatTime(notification.created_at)}
        </p>
      </div>
      {!notification.is_read ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Mark as read"
          disabled={pending}
          onClick={(event) => {
            event.preventDefault();
            markRead();
          }}
        >
          <Check className="size-4" aria-hidden />
        </Button>
      ) : null}
    </div>
  );

  if (notification.action_path) {
    return (
      <Link
        href={notification.action_path}
        onClick={markRead}
        className="block"
      >
        {body}
      </Link>
    );
  }
  return body;
}
