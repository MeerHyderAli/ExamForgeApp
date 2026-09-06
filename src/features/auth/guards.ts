import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";

/**
 * Server-side guard for protected routes.
 *
 * Returns the authenticated user, or redirects to the login page when the
 * request has no valid session. This runs on the server for every request —
 * it is not a client-side check.
 */
export async function requireUser(): Promise<User> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
  }

  return user;
}

/**
 * Server-side guard for guest-only routes (login, signup).
 *
 * Already-authenticated users are redirected away from the auth forms —
 * to `next` when a valid one was supplied (e.g. the page they were trying
 * to reach), otherwise to the dashboard.
 */
export async function requireGuest(next?: string): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect(next ?? "/dashboard");
  }
}
