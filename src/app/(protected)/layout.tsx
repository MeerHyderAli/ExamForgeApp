import type { ReactNode } from "react";

import { requireUser } from "@/features/auth/guards";

// Auth-dependent routes render per request (they read the session cookie);
// never statically prerender them.
export const dynamic = "force-dynamic";

/**
 * Layout for all authenticated routes.
 *
 * The `requireUser()` guard runs on the server for every request to any
 * child route: unauthenticated users are redirected to /auth/login before
 * anything is rendered. The chrome (header/nav) is rendered by the child
 * layouts — onboarding gets a minimal header, the app gets full navigation.
 */
export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <>{children}</>;
}
