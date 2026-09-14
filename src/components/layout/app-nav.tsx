"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { APP_NAV_LINKS, isActivePath, MOBILE_NAV_LINKS } from "./nav-links";

/**
 * Compact horizontal navigation (used only where a sidebar is not present,
 * e.g. legacy callers). Hidden below `md`.
 */
export function AppNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="hidden md:block">
      <ul className="flex items-center gap-1">
        {APP_NAV_LINKS.map(({ href, label, icon: Icon }) => {
          const active = isActivePath(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                data-app-navigation
                data-navigation-label={label}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                  "hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                  active ? "bg-primary-soft text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Mobile bottom tab bar: six thumb-reachable tabs, floating with blur. Shown below `md`. */
export function MobileTabBar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
      <ul className="bg-card/90 elevation-3 supports-[backdrop-filter]:bg-card/75 grid rounded-2xl border backdrop-blur-lg" style={{ gridTemplateColumns: `repeat(${MOBILE_NAV_LINKS.length}, minmax(0, 1fr))` }}>
        {MOBILE_NAV_LINKS.map(({ href, label, shortLabel, icon: Icon }) => {
          const active = isActivePath(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                data-app-navigation
                data-navigation-label={label}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-medium outline-none transition-colors", "focus-visible:bg-accent", active ? "text-primary" : "text-muted-foreground")}
              >
                {active ? <span aria-hidden="true" className="bg-primary absolute top-1 h-1 w-6 rounded-full" /> : null}
                <span className={cn("flex size-7 items-center justify-center rounded-lg transition-colors", active && "bg-primary-soft")}>
                  <Icon className={cn("size-5", active && "stroke-[2.25]")} aria-hidden="true" />
                </span>
                <span aria-hidden={shortLabel ? true : undefined} className="max-w-full truncate">
                  {shortLabel ?? label}
                </span>
                {shortLabel ? <span className="sr-only">{label}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
