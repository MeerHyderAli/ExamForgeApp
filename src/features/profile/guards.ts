import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { requireUser } from "@/features/auth/guards";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";
import type { Profile, ProfileWithAcademics } from "@/types";

/**
 * Onboarding-aware guards, layered on top of `requireUser()`.
 *
 * Flow (see docs/SPEC.md §16, Phase 4):
 *   authenticated → profile.onboarding_completed ? app : /onboarding
 *
 * A missing profile (migrations not yet applied, or trigger raced) is
 * treated as "not onboarded"; the onboarding page then surfaces a clear
 * "academic data unavailable" state instead of crashing. Database errors
 * are also treated as "unknown → not onboarded" so a DB outage never locks
 * users out of the auth pages or causes a redirect loop:
 *   - app routes  → /onboarding (needs a profile anyway)
 *   - /onboarding → renders with an error banner (never redirects away)
 */

export type ProfileLookup =
  | { status: "ok"; profile: Profile }
  | { status: "missing" }
  | { status: "error" };

export type ProfileWithAcademicsLookup =
  | { status: "ok"; profile: ProfileWithAcademics }
  | { status: "missing" }
  | { status: "error" };

/**
 * The single per-request profile read. Memoised with React `cache` keyed
 * ONLY by `userId` — it creates its own RLS-scoped client internally, so the
 * layout guard, the page, the header and any server action in the same
 * request all share ONE joined `profiles` query (previously each authenticated
 * page issued two: a plain `select *` here plus a separate joined read in the
 * page, because `getProfileWithAcademics(db, …)` was keyed by the throwaway
 * `db` object and never deduplicated). The join to scheme/branch/semester is a
 * single round-trip and a strict superset of the plain profile, so nothing
 * that only needs `role`/`onboarding_completed` pays an extra request.
 *
 * Security is unchanged: the internal client uses the same request cookies as
 * every other server client, RLS still restricts the row to the signed-in
 * user, and the result is per-request only (React `cache` never leaks across
 * requests).
 */
export const loadProfileWithAcademics = cache(
  async (userId: string): Promise<ProfileWithAcademicsLookup> => {
    try {
      const supabase = await createClient();
      const profile = await getProfileWithAcademics(supabase, userId);
      return profile ? { status: "ok", profile } : { status: "missing" };
    } catch {
      return { status: "error" };
    }
  }
);

/**
 * Plain-profile view of the same cached read (no extra round-trip). Kept for
 * the many callers that don't need the academic joins (admin/onboarding guards,
 * post-auth destination).
 */
export const loadProfile = cache(async (userId: string): Promise<ProfileLookup> => {
  const lookup = await loadProfileWithAcademics(userId);
  if (lookup.status !== "ok") return lookup;
  const { academic, ...profile } = lookup.profile;
  void academic;
  return { status: "ok", profile };
});

/** For app routes: authenticated AND onboarded, else → /onboarding. */
export async function requireOnboardedUser(): Promise<{
  user: User;
  profile: ProfileWithAcademics;
}> {
  const user = await requireUser();
  const lookup = await loadProfileWithAcademics(user.id);

  if (lookup.status !== "ok" || !lookup.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return { user, profile: lookup.profile };
}

/** For /onboarding: authenticated AND NOT onboarded, else → /dashboard. */
export async function requireOnboardingUser(): Promise<{
  user: User;
  lookup: ProfileLookup;
}> {
  const user = await requireUser();
  const lookup = await loadProfile(user.id);

  if (lookup.status === "ok" && lookup.profile.onboarding_completed) {
    redirect("/dashboard");
  }

  return { user, lookup };
}

/**
 * Where to send a freshly authenticated user. Used by the login / signup
 * flows so the "next" decision is made once, server-side.
 */
export async function postAuthDestination(userId: string): Promise<string> {
  const lookup = await loadProfile(userId);
  return lookup.status === "ok" && lookup.profile.onboarding_completed
    ? "/dashboard"
    : "/onboarding";
}
