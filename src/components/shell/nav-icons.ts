import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  FolderTree,
  Landmark,
  Layers,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
} from "lucide-react";

import type { NavIconName } from "@/config/navigation";

/** Client-side resolution of nav icon names to Lucide components. */
export const NAV_ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  bell: Bell,
  building: Building2,
  landmark: Landmark,
  "folder-tree": FolderTree,
  layers: Layers,
  briefcase: Briefcase,
  calendar: CalendarDays,
  users: Users,
  scroll: ScrollText,
  settings: Settings,
};
