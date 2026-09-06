import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logout } from "@/features/auth/actions";
import { APP_NAME } from "@/lib/constants";

/**
 * App shell header for authenticated (protected) routes.
 *
 * Server component: the logout button is a plain form wrapping the
 * `logout` server action — no client JavaScript required.
 */
export function AppHeader({ email }: { email: string }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 font-semibold tracking-tight"
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <GraduationCap className="size-4" aria-hidden="true" />
          </span>
          {APP_NAME}
        </Link>

        <div className="flex items-center gap-3">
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
        </div>
      </div>
    </header>
  );
}
