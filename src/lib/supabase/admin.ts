import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

/**
 * Supabase service-role client for trusted, server-side operations only
 * (database seeding, administrative queries, background jobs).
 *
 * SECURITY: the service role key bypasses Row Level Security. This module
 * imports "server-only", so bundling it into a client bundle fails the
 * build. Never import this from Client Components, and never expose the
 * service role key to the browser.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
        "SUPABASE_SERVICE_ROLE_KEY are required for the admin client. " +
        "Copy .env.example to .env.local and fill in your project values."
    );
  }

  return createSupabaseClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
