import type { LucideIcon } from "lucide-react";
import { BookOpen, BookOpenCheck, Bot, Calculator, ClipboardList, FileQuestion, Gauge, GraduationCap, History, LayoutDashboard, Library, LineChart, ListChecks, Search, Sparkles, Star, UserRound } from "lucide-react";

/** Primary navigation for the authenticated app. Single source of truth. */
export interface AppNavLink {
  href: "/dashboard" | "/my-semester" | "/search" | "/ask" | "/assistant" | "/quiz" | "/answers" | "/student-corner" | "/pyqs" | "/important-questions" | "/performance" | "/study-plan" | "/exam-prep" | "/readiness" | "/progress" | "/results" | "/profile";
  label: string;
  icon: LucideIcon;
  /** Short label for the mobile tab bar (falls back to `label`). */
  shortLabel?: string;
  /**
   * Hidden from the mobile bottom bar to keep it at six thumb-sized tabs.
   * Profile stays reachable from the account menu; secondary utilities such
   * as Performance and private Results stay in desktop navigation / the
   * dashboard's More tools disclosure, never as permanent mobile tabs.
   */
  mobile?: false;
}

export const APP_NAV_LINKS: readonly AppNavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/my-semester", label: "My Semester", icon: GraduationCap, mobile: false },
  { href: "/search", label: "Search", icon: Search, mobile: false },
  { href: "/student-corner", label: "Student Corner", shortLabel: "Resources", icon: BookOpen },
  { href: "/pyqs", label: "PYQs", icon: FileQuestion, mobile: false },
  { href: "/important-questions", label: "Important Questions", shortLabel: "Important", icon: Star },
  { href: "/quiz", label: "Quiz", icon: ListChecks },
  { href: "/exam-prep", label: "Exam Prep", icon: BookOpenCheck, mobile: false },
  { href: "/study-plan", label: "Study Plan", icon: ClipboardList, mobile: false },
  { href: "/performance", label: "Performance", icon: LineChart, mobile: false },
  { href: "/progress", label: "Progress", icon: History, mobile: false },
  { href: "/readiness", label: "Readiness", icon: Gauge, mobile: false },
  { href: "/results", label: "Results", icon: Calculator, mobile: false },
  { href: "/assistant", label: "AI Assistant", icon: Bot, mobile: false },
  { href: "/answers", label: "Answers", icon: Library },
  { href: "/ask", label: "Ask AI", icon: Sparkles },
  { href: "/profile", label: "Profile", icon: UserRound, mobile: false },
];

/** Links shown in the mobile bottom tab bar. */
export const MOBILE_NAV_LINKS: readonly AppNavLink[] = APP_NAV_LINKS.filter((l) => l.mobile !== false);

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
