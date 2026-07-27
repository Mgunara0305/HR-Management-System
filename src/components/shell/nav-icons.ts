import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CircleUserRound,
  FolderTree,
  IdCard,
  Inbox,
  Landmark,
  Layers,
  LayoutDashboard,
  Network,
  ScrollText,
  Settings,
  Upload,
  Users,
  UsersRound,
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
  people: UsersRound,
  "id-card": IdCard,
  network: Network,
  inbox: Inbox,
  upload: Upload,
  "user-circle": CircleUserRound,
  team: Users,
};
