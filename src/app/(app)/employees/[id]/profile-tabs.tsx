"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const TABS = [
  { href: "", label: "Overview" },
  { href: "/personal", label: "Personal" },
  { href: "/employment", label: "Employment" },
  { href: "/payroll", label: "Payroll" },
  { href: "/talent", label: "Talent" },
  { href: "/family", label: "Family" },
  { href: "/documents", label: "Documents" },
  { href: "/history", label: "History" },
  { href: "/notes", label: "Notes" },
] as const;

export function ProfileTabs({ base }: { base: string }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Employee profile sections" className="border-b">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {TABS.map((tab) => {
          const target = `${base}${tab.href}`;
          const active =
            tab.href === ""
              ? pathname === base
              : pathname === target || pathname.startsWith(`${target}/`);
          return (
            <li key={tab.label} className="shrink-0">
              <Link
                href={target}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-block border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
