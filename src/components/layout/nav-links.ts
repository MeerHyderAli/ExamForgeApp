import type { LucideIcon } from "lucide-react";
import { Bookmark, LayoutDashboard, Library, ListChecks, Sparkles, UserRound } from "lucide-react";

/** Primary navigation for the authenticated app. Single source of truth. */
export interface AppNavLink {
  href: "/dashboard" | "/ask" | "/quiz" | "/answers" | "/saved" | "/profile";
  label: string;
  icon: LucideIcon;
}

export const APP_NAV_LINKS: readonly AppNavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/ask", label: "Ask AI", icon: Sparkles },
  { href: "/quiz", label: "Quiz", icon: ListChecks },
  { href: "/answers", label: "Answers", icon: Library },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: UserRound },
];

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
