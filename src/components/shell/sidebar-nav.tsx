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
          {/* Sidebar-scoped ink, not `text-muted-foreground`. The page's muted
              grey was picked to sit on white; on the indigo it is barely
              there. Everything inside the sidebar derives from
              `--sidebar-foreground` so it follows the surface it is on. */}
          {/* 65%, not 55%. At 55% this measured 4.51:1 against the navy —
              over the 4.5 threshold by a hundredth, which is not a margin. It
              is small uppercase text, the hardest thing on the panel to read. */}
          <p className="mb-2 px-3 text-xs font-semibold tracking-wider text-sidebar-foreground/65 uppercase">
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
                        ? // The edge bar is a light accent rather than the
                          // brand blue: blue on indigo is nearly the same
                          // value, and the bar disappeared.
                          "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-1 before:rounded-r-full before:bg-sidebar-ring"
                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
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
