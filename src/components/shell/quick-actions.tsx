import Link from "next/link";
import {
  CalendarPlus,
  ClipboardCheck,
  Clock,
  FileText,
  HardHat,
  Receipt,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { PERMISSIONS } from "@/lib/permissions/keys";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * The handful of things somebody came to the dashboard to do.
 *
 * Every action is gated on the permission its destination requires, so nobody
 * is offered a tile that will refuse them. Offering a route that ends in a
 * denial is worse than not offering it: it reads as a broken system rather
 * than a boundary.
 *
 * Permission is not quite the same as usefulness, and the gap is worth naming.
 * An IT administrator holds `attendance.self` and `payslips.read_own` by role
 * but has no employee record, so those tiles lead to a page that tells them so.
 * That is a correct page rather than a refusal, and closing the gap properly
 * would mean resolving `current_employee_id` here — a round trip on every
 * dashboard load to hide two tiles from a handful of accounts. Not worth it,
 * but not invisible either.
 *
 * The order is fixed rather than personalised. A control that moves between
 * visits cannot be learned, and these are meant to become muscle memory.
 *
 * Ordered by how often they are wanted, not by module: requesting leave and
 * checking attendance are daily; a safety report is rare but wanted urgently
 * when it is wanted, so it stays visible rather than being buried.
 */

type QuickAction = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Permission the destination requires. Absent means everyone signed in. */
  permission?: string;
};

const ACTIONS: QuickAction[] = [
  {
    label: "Request leave",
    href: "/leave",
    icon: CalendarPlus,
    permission: PERMISSIONS.LEAVE_REQUEST,
  },
  {
    label: "My attendance",
    href: "/attendance",
    icon: Clock,
    permission: PERMISSIONS.ATTENDANCE_SELF,
  },
  {
    label: "Approvals",
    href: "/approvals",
    icon: ClipboardCheck,
    permission: PERMISSIONS.LEAVE_APPROVE,
  },
  {
    label: "Claim an expense",
    href: "/my/expenses",
    icon: Receipt,
    permission: PERMISSIONS.EXPENSES_CLAIM,
  },
  {
    label: "My payslips",
    href: "/my/payslips",
    icon: FileText,
    permission: PERMISSIONS.PAYSLIPS_READ_OWN,
  },
  {
    label: "Report an incident",
    href: "/safety/report",
    icon: HardHat,
    permission: PERMISSIONS.SAFETY_REPORT,
  },
];

export function QuickActions({
  permissions,
}: {
  /** Readonly on purpose: this component decides what to show, never grants. */
  permissions: ReadonlySet<string>;
}) {
  const available = ACTIONS.filter(
    (a) => !a.permission || permissions.has(a.permission),
  );

  // Nothing to offer is a legitimate outcome — an auditor has read access and
  // no actions. An empty panel with a heading would be worse than no panel.
  if (available.length === 0) return null;

  return (
    <section aria-labelledby="quick-actions">
      <h2
        id="quick-actions"
        className="mb-3 text-sm font-medium tracking-wider text-muted-foreground uppercase"
      >
        Quick actions
      </h2>
      <Card className="p-2">
        {/*
          `auto-fit` with a minimum width rather than a fixed column count.
          The row has to look deliberate whether somebody sees six tiles or
          two, and a four-column grid holding two tiles leaves an obvious hole.
          This way they fill the width they are given at any count.
        */}
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-1">
          {available.map((action) => (
            <li key={action.href}>
              <Link
                href={action.href}
                className={cn(
                  "flex h-full flex-col items-center gap-2 rounded-lg px-3 py-4 text-center",
                  "transition-colors hover:bg-muted",
                  "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                )}
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <action.icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-medium text-foreground">
                  {action.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
