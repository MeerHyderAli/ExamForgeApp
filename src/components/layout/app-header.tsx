import Link from "next/link";
import { Bell, GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { logout } from "@/features/auth/actions";
import { APP_NAME } from "@/lib/constants";

import { MobileTabBar } from "./app-nav";
import { Breadcrumbs } from "./breadcrumbs";
import { HeaderSearch } from "./header-search";
import { UserMenu } from "./user-menu";

/**
 * Sticky top header for authenticated routes.
 *
 * - With `showNav` (default): breadcrumbs / page title (derived from the
 *   pathname), quick search (jump to a page), notifications placeholder,
 *   theme toggle and the profile menu. The primary navigation lives in the
 *   desktop sidebar and the mobile tab bar.
 * - `showNav={false}` (onboarding): brand + Sign out only.
 */
export function AppHeader({
  email,
  name = null,
  showNav = true,
  isAdmin = false,
}: {
  email: string;
  name?: string | null;
  showNav?: boolean;
  /** Server-determined; only toggles the Admin menu link. */
  isAdmin?: boolean;
}) {
  return (
    <>
      <header className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-30 border-b backdrop-blur-lg">
        <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href={showNav ? "/dashboard" : "/"} className={showNav ? "flex shrink-0 items-center gap-2 font-semibold tracking-tight md:hidden" : "flex shrink-0 items-center gap-2 font-semibold tracking-tight"}>
              <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg">
                <GraduationCap className="size-4" aria-hidden="true" />
              </span>
              <span className={showNav ? "sr-only sm:not-sr-only" : ""}>{APP_NAME}</span>
            </Link>
            {showNav ? <Breadcrumbs className="hidden md:flex" /> : null}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {showNav ? (
              <>
                <HeaderSearch />
                <Button variant="ghost" size="icon" aria-label="Notifications (coming soon)" title="Notifications (coming soon)" className="relative" disabled>
                  <Bell aria-hidden="true" />
                </Button>
                <ThemeToggle className="md:hidden" />
                <UserMenu name={name} email={email} isAdmin={isAdmin} />
              </>
            ) : (
              <>
                <span className="text-muted-foreground hidden max-w-52 truncate text-sm sm:block" title={email}>
                  {email}
                </span>
                <ThemeToggle />
                <form action={logout}>
                  <Button variant="outline" size="sm">
                    Sign out
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      </header>
      {showNav ? <MobileTabBar /> : null}
    </>
  );
}
