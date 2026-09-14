"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { GraduationCap, LogOut, PanelLeftClose, PanelLeftOpen, ShieldCheck, UserRound } from "lucide-react";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import { logout } from "@/features/auth/actions";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

import { APP_NAV_LINKS, isActivePath } from "./nav-links";

const COLLAPSE_KEY = "examforge-sidebar";
const COLLAPSE_EVENT = "examforge-sidebar-change";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}
function subscribeCollapsed(cb: () => void) {
  window.addEventListener(COLLAPSE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/**
 * Desktop sidebar (md+). Collapsible to an icon rail; the preference is kept
 * in localStorage. Active page is highlighted with a pill. Order comes from
 * `APP_NAV_LINKS` (single source of truth shared with the mobile tab bar).
 */
export function AppSidebar({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  const toggle = () => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "0" : "1");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  };

  const primary = APP_NAV_LINKS.filter((l) => l.href !== "/profile");

  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={cn("bg-card/80 sticky top-0 hidden h-svh shrink-0 flex-col border-r backdrop-blur transition-[width] duration-200 ease-out md:flex", collapsed ? "w-[4.25rem]" : "w-64")}
      aria-label="Sidebar"
    >
      <div className={cn("flex h-16 items-center gap-2 px-3", collapsed && "justify-center")}>
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 rounded-lg font-semibold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="bg-primary text-primary-foreground elevation-1 flex size-9 shrink-0 items-center justify-center rounded-xl">
            <GraduationCap className="size-5" aria-hidden="true" />
          </span>
          {!collapsed ? <span className="truncate text-[15px]">{APP_NAME}</span> : <span className="sr-only">{APP_NAME}</span>}
        </Link>
      </div>

      <nav aria-label="Primary" className="scrollbar-none flex-1 overflow-y-auto px-2 py-2">
        <ul className="space-y-0.5">
          {primary.map(({ href, label, icon: Icon }) => {
            const active = isActivePath(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  data-app-navigation
                  data-navigation-label={label}
                  title={collapsed ? label : undefined}
                  className={cn(
                    "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 outline-none",
                    "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    active ? "bg-primary-soft text-primary" : "text-muted-foreground",
                    collapsed && "justify-center px-0"
                  )}
                >
                  {active ? <span aria-hidden="true" className="bg-primary absolute top-1/2 -left-2 h-5 w-1 -translate-y-1/2 rounded-r-full" /> : null}
                  <Icon className={cn("size-[18px] shrink-0", active && "stroke-[2.25]")} aria-hidden="true" />
                  {collapsed ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="space-y-0.5 border-t p-2">
        <Link
          href="/profile"
          aria-current={isActivePath(pathname, "/profile") ? "page" : undefined}
          title={collapsed ? "Profile" : undefined}
          className={cn("text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-[3px]", isActivePath(pathname, "/profile") && "bg-primary-soft text-primary", collapsed && "justify-center px-0")}
        >
          <UserRound className="size-[18px]" aria-hidden="true" />
          {collapsed ? <span className="sr-only">Profile</span> : "Profile"}
        </Link>
        {isAdmin ? (
          <Link href="/admin" title={collapsed ? "Admin" : undefined} className={cn("text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-[3px]", collapsed && "justify-center px-0")}>
            <ShieldCheck className="size-[18px]" aria-hidden="true" />
            {collapsed ? <span className="sr-only">Admin</span> : "Admin"}
          </Link>
        ) : null}
        <div className={cn("flex items-center gap-1 pt-1", collapsed ? "flex-col" : "justify-between")}>
          <ThemeToggle />
          <form action={logout}>
            <button type="submit" className="text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex size-10 items-center justify-center rounded-lg outline-none focus-visible:ring-[3px]" aria-label="Log out" title="Log out">
              <LogOut className="size-[18px]" aria-hidden="true" />
            </button>
          </form>
          <button type="button" onClick={toggle} aria-pressed={collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex size-10 items-center justify-center rounded-lg outline-none focus-visible:ring-[3px]">
            {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden="true" /> : <PanelLeftClose className="size-[18px]" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
