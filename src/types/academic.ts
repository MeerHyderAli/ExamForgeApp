/**
 * Academic hierarchy types.
 *
 * These define the shape of the VTU academic data model
 * (scheme → branch → semester → subject → module) as stored in Supabase
 * and consumed by API responses and the UI.
 *
 * The DATA lives in the database (seeded in Phase 3) — never hardcode
 * academic data in React components.
 */

export interface Scheme {
  id: string;
  name: string;
  year: number;
  created_at: string;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  created_at: string;
}

export interface Semester {
  id: string;
  number: number;
  branch_id: string;
  scheme_id: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  branch_id: string;
  semester_id: string;
  scheme_id: string;
}

export interface Module {
  id: string;
  name: string;
  number: number;
  subject_id: string;
}

/** A subject together with its modules, for selection UIs. */
export interface SubjectWithModules extends Subject {
  modules: Module[];
}
