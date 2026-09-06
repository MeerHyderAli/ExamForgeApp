import type { Tables } from "./database";

/**
 * Academic hierarchy types.
 *
 * These define the shape of the VTU academic data model
 * (scheme → branch → semester → subject → module) as stored in Supabase
 * and consumed by API responses and the UI. They are derived from the
 * generated `Database` type in `./database` (single source of truth).
 *
 * The DATA lives in the database (seeded in
 * `supabase/migrations/*_seed_academic_data.sql`) — never hardcode
 * academic data in React components.
 */

export type Scheme = Tables<"schemes">;
export type Branch = Tables<"branches">;
export type Semester = Tables<"semesters">;
export type Subject = Tables<"subjects">;
export type Module = Tables<"modules">;

/** A subject together with its modules, for selection UIs. */
export interface SubjectWithModules extends Subject {
  modules: Module[];
}
