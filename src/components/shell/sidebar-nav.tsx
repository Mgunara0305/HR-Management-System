"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { NavSection } from "@/config/navigation";
import { NAV_ICONS } from "@/components/shell/nav-icons";
import { cn } from "@/lib/utils";

export function SidebarNav({
  sections,
  onNavigate,
}: {
  sections: NavSection[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main navigation" className="flex flex-col">
      {sections.map((section, index) => (
        <div
          key={section.title}
          className={cn(
            "py-4",
            // A hairline between groups reads as structure at a glance, where
            // spacing alone leaves a long list looking undifferentiated.
            index > 0 && "border-t border-sidebar-border",
          )}
        >
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {section.title}
          </p>
          <ul className="grid gap-1">
            {section.items.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = NAV_ICONS[item.icon];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                      // The active row carries a bar on the sidebar's own edge
                      // rather than only a fill, so the current section is
                      // findable peripherally without reading the label.
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-1 before:rounded-r-full before:bg-primary"
                        : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4.5 shrink-0" aria-hidden />
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
