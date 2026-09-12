import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { postAuthDestination } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side guard for protected routes.
 *
 * Returns the authenticated user, or redirects to the login page when the
 * request has no valid session. This runs on the server for every request —
 * it is not a client-side check. Memoised per request with React `cache`
 * so nested layouts/pages share one `getUser()` call.
 */
export const requireUser = cache(async (): Promise<User> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
  }

  return user;
});

/**
 * Server-side guard for guest-only routes (login, signup).
 *
 * Already-authenticated users are redirected away from the auth forms —
 * to /onboarding if their academic profile isn't complete, else to `next`
 * when a valid one was supplied (e.g. the page they were trying to reach),
 * otherwise to the dashboard.
 */
export async function requireGuest(next?: string): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const destination = await postAuthDestination(user.id);
    redirect(destination === "/onboarding" ? destination : (next ?? destination));
  }
}
