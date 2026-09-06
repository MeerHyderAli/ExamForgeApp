import type { ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { requireUser } from "@/features/auth/guards";

// Auth-dependent routes render per request (they read the session cookie);
// never statically prerender them.
export const dynamic = "force-dynamic";

/**
 * Layout for all authenticated routes (dashboard, onboarding, ask, quiz,
 * saved, profile).
 *
 * The `requireUser()` guard runs on the server for every request to any
 * child route: unauthenticated users are redirected to /auth/login before
 * anything is rendered.
 */
export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();

  return (
    <>
      <AppHeader email={user.email ?? ""} />
      <main className="flex-1">{children}</main>
    </>
  );
}
