import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { requireUser } from "@/features/auth/guards";
import { loadProfile } from "@/features/profile/guards";
import { isAdminProfile } from "@/types";
import type { Profile } from "@/types";

/**
 * Admin authorization (Phase 11A), layered on the existing guards.
 *
 *   authenticated?  no  → /auth/login (via requireUser)
 *   profile.role === 'admin'?  no  → /dashboard (student app; never an
 *                                    admin 403 page that advertises the area)
 *
 * The role is read from the database with the caller's own RLS-scoped
 * session; the client never supplies it. Every admin server action calls
 * `requireAdminActor()` independently — layouts are not a security boundary.
 */

export class AdminAccessDeniedError extends Error {
  constructor() {
    super("Admin access required.");
    this.name = "AdminAccessDeniedError";
  }
}

/** For server actions: throws instead of redirecting. */
export async function requireAdminActor(): Promise<{ user: User; profile: Profile }> {
  const user = await requireUser();
  const lookup = await loadProfile(user.id);
  if (lookup.status !== "ok" || !isAdminProfile(lookup.profile)) throw new AdminAccessDeniedError();
  return { user, profile: lookup.profile };
}

/** For admin layouts / pages: non-admins are sent to the student dashboard. */
export async function requireAdmin(): Promise<{ user: User; profile: Profile }> {
  try {
    return await requireAdminActor();
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) redirect("/dashboard");
    throw e;
  }
}
