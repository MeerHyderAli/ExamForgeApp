import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { requireUser } from "@/features/auth/guards";
import { getProfile } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types";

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

/**
 * Memoised per request (React `cache`), so the layout guard, the page, and
 * the header share ONE profile query instead of each issuing their own.
 */
export const loadProfile = cache(async (userId: string): Promise<ProfileLookup> => {
  try {
    const supabase = await createClient();
    const profile = await getProfile(supabase, userId);
    return profile ? { status: "ok", profile } : { status: "missing" };
  } catch {
    return { status: "error" };
  }
});

/** For app routes: authenticated AND onboarded, else → /onboarding. */
export async function requireOnboardedUser(): Promise<{
  user: User;
  profile: Profile;
}> {
  const user = await requireUser();
  const lookup = await loadProfile(user.id);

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
