import type { ReactNode } from "react";

import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/features/admin/guards";

export const dynamic = "force-dynamic";

/**
 * Layout for /admin/*. `requireAdmin()` runs on the server for every
 * request: unauthenticated → /auth/login, non-admin → /dashboard. Pages and
 * actions re-check independently; this layout only provides the chrome.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await requireAdmin();
  return (
    <AdminShell name={profile.full_name} email={user.email ?? profile.email ?? ""}>
      {children}
    </AdminShell>
  );
}
