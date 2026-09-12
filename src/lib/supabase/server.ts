import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/types/database";

/**
 * Supabase client for the server.
 *
 * Use this in Server Components, Server Actions, and Route Handlers.
 * It reads and refreshes the auth session from cookies on every request.
 *
 * NOTE: create a fresh client per request (call `createClient()` again) —
 * reusing one across requests would miss per-response cache headers that
 * `@supabase/ssr` expects to set alongside cookie writes.
 */
export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY are required. Copy .env.example to " +
        ".env.local and fill in your project values."
    );
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component, where writing cookies is not
          // allowed. Session refreshes are handled by the request proxy,
          // so this is safe to ignore.
        }
      },
    },
  });
}
