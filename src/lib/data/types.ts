import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

/**
 * Typed Supabase client accepted by every data-access function.
 *
 * Callers create the client for their context (server component / server
 * action / route handler → `@/lib/supabase/server`; trusted jobs →
 * `@/lib/supabase/admin`) and pass it in. Data functions never create
 * clients themselves, which keeps them testable and RLS-aware: with the
 * regular server client every query is automatically scoped to the
 * signed-in user by the database policies.
 */
export type DbClient = SupabaseClient<Database>;

/** Thrown by data-access functions when Supabase reports an error. */
export class DataError extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message);
    this.name = "DataError";
  }
}

/** Postgres SQLSTATE for unique-constraint violations (e.g. duplicate bookmark). */
export const UNIQUE_VIOLATION = "23505";

/** Postgres SQLSTATE for foreign-key violations. */
export const FOREIGN_KEY_VIOLATION = "23503";
