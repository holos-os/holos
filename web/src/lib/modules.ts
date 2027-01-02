import { CalendarDays, type LucideIcon, Settings, ShieldCheck, Users } from "lucide-react";

import type { FileRoutesByTo } from "@/routeTree.gen";

export interface Module {
  to: keyof FileRoutesByTo;
  label: string;
  icon: LucideIcon;
  /** False until there is something behind the link. */
  available: boolean;
}

/** What the navigation, the account menu and the dashboard link to, in order. */
export const modules = {
  people: { to: "/people", label: "People", icon: Users, available: false },
  calendar: { to: "/calendar", label: "Calendar", icon: CalendarDays, available: false },
  settings: { to: "/settings", label: "Settings", icon: Settings, available: false },
  admin: { to: "/admin", label: "Admin", icon: ShieldCheck, available: false },
} satisfies Record<string, Module>;
