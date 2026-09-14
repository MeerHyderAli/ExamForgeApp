/**
 * Data access layer — the only place the app builds Supabase queries.
 *
 * Every function takes a typed client (`DbClient`) as its first argument.
 * Use `createClient()` from `@/lib/supabase/server` in server components /
 * actions / route handlers so RLS scopes results to the signed-in user.
 *
 * UI components must not import `supabase.from(...)` directly — go through
 * these modules instead.
 */
export * from "./academic";
export * from "./academic-results";
export * from "./answers";
export * from "./billing";
export * from "./dashboard";
export * from "./documents";
export * from "./profiles";
export * from "./quizzes";
export * from "./saved-answers";
export * from "./support-requests";
export * from "./types";
