"use client";

import { useState } from "react";
import { Menu } from "lucide-react";

import type { NavSection } from "@/config/navigation";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarNav } from "@/components/shell/sidebar-nav";

export function MobileNav({ sections }: { sections: NavSection[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      {/* The drawer carries the sidebar surface, not the page one. It renders
          the same SidebarNav, and that nav's ink is now light — on the default
          background it would be white text on light grey. */}
      <SheetContent
        side="left"
        className="w-72 overflow-y-auto border-sidebar-border bg-sidebar p-4 text-sidebar-foreground"
      >
        <SheetHeader className="p-0 pb-4">
          <SheetTitle className="px-3 text-left text-sidebar-foreground">
            IHRMS
          </SheetTitle>
        </SheetHeader>
        <SidebarNav sections={sections} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
