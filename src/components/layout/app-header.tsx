import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logout } from "@/features/auth/actions";
import { APP_NAME } from "@/lib/constants";

import { AppNav, MobileTabBar } from "./app-nav";
import { UserMenu } from "./user-menu";

/**
 * App shell header for authenticated routes.
 *
 * - `showNav` (default true): primary navigation + user menu. Pass `false`
 *   during onboarding, where the app isn't reachable yet — only a Sign out
 *   button is shown.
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
      <header className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-40 border-b backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href={showNav ? "/dashboard" : "/"}
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight"
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <GraduationCap className="size-4" aria-hidden="true" />
            </span>
            <span className="hidden sm:inline">{APP_NAME}</span>
          </Link>

          {showNav ? <AppNav /> : null}

          <div className="flex items-center gap-3">
            {showNav ? (
              <UserMenu name={name} email={email} isAdmin={isAdmin} />
            ) : (
              <>
                <span
                  className="hidden max-w-52 truncate text-sm text-muted-foreground sm:block"
                  title={email}
                >
                  {email}
                </span>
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
