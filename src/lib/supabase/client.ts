import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/types/database";

/**
 * Supabase client for the browser.
 *
 * Use this in Client Components and "use client" hooks only. For
 * Server Components, Server Actions, and Route Handlers use
 * `@/lib/supabase/server` instead.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY are required. Copy .env.example to " +
        ".env.local and fill in your project values."
    );
  }

  return createBrowserClient<Database>(url, anonKey);
}
