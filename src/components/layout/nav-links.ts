import type { LucideIcon } from "lucide-react";
import { Bookmark, GraduationCap, LayoutDashboard, Library, ListChecks, Sparkles, Star, UserRound } from "lucide-react";

/** Primary navigation for the authenticated app. Single source of truth. */
export interface AppNavLink {
  href: "/dashboard" | "/ask" | "/quiz" | "/answers" | "/saved" | "/student-corner" | "/important-questions" | "/profile";
  label: string;
  icon: LucideIcon;
  /** Short label for the mobile tab bar (falls back to `label`). */
  shortLabel?: string;
  /**
   * Hidden from the mobile bottom bar to keep it at seven thumb-sized tabs.
   * Profile stays reachable from the account menu (top right).
   */
  mobile?: false;
}

export const APP_NAV_LINKS: readonly AppNavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/ask", label: "Ask AI", icon: Sparkles },
  { href: "/quiz", label: "Quiz", icon: ListChecks },
  { href: "/answers", label: "Answers", icon: Library },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/student-corner", label: "Student Corner", shortLabel: "Resources", icon: GraduationCap },
  { href: "/important-questions", label: "Important Questions", shortLabel: "Important", icon: Star },
  { href: "/profile", label: "Profile", icon: UserRound, mobile: false },
];

/** Links shown in the mobile bottom tab bar. */
export const MOBILE_NAV_LINKS: readonly AppNavLink[] = APP_NAV_LINKS.filter((l) => l.mobile !== false);

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
