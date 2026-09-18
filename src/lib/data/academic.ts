import "server-only";

import type { Branch, Module, Scheme, Semester, Subject, SubjectWithModules } from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * Read access to the academic hierarchy
 * (scheme → branch → semester → subject → module).
 *
 * All rows come from the database — never hardcode academic data in the UI.
 * RLS already hides inactive schemes / branches / subjects from students.
 */

export async function listSchemes(db: DbClient): Promise<Scheme[]> {
  const { data, error } = await db
    .from("schemes")
    .select("*")
    .order("year", { ascending: false, nullsFirst: false })
    .order("name");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function listBranches(db: DbClient): Promise<Branch[]> {
  const { data, error } = await db.from("branches").select("*").order("name");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Semesters available for a (scheme, branch) pair, ordered by number. */
export async function listSemesters(
  db: DbClient,
  params: { schemeId: string; branchId: string }
): Promise<Semester[]> {
  const { data, error } = await db
    .from("semesters")
    .select("*")
    .eq("scheme_id", params.schemeId)
    .eq("branch_id", params.branchId)
    .order("number");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Subjects taught in a semester (the semester already implies scheme + branch). */
export async function listSubjects(
  db: DbClient,
  params: { semesterId: string }
): Promise<Subject[]> {
  const { data, error } = await db
    .from("subjects")
    .select("*")
    .eq("semester_id", params.semesterId)
    .order("code", { nullsFirst: false })
    .order("name");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Subjects in a semester with their modules, for the subject/module pickers. */
export async function listSubjectsWithModules(
  db: DbClient,
  params: { semesterId: string }
): Promise<SubjectWithModules[]> {
  const { data, error } = await db
    .from("subjects")
    .select("*, modules(*)")
    .eq("semester_id", params.semesterId)
    .order("code", { nullsFirst: false })
    .order("name")
    .order("number", { referencedTable: "modules" });
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function listModules(
  db: DbClient,
  params: { subjectId: string }
): Promise<Module[]> {
  const { data, error } = await db
    .from("modules")
    .select("*")
    .eq("subject_id", params.subjectId)
    .order("number");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function getSubject(db: DbClient, subjectId: string): Promise<Subject | null> {
  const { data, error } = await db.from("subjects").select("*").eq("id", subjectId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function getModule(db: DbClient, moduleId: string): Promise<Module | null> {
  const { data, error } = await db.from("modules").select("*").eq("id", moduleId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function getScheme(db: DbClient, schemeId: string): Promise<Scheme | null> {
  const { data, error } = await db.from("schemes").select("*").eq("id", schemeId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function getBranch(db: DbClient, branchId: string): Promise<Branch | null> {
  const { data, error } = await db.from("branches").select("*").eq("id", branchId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function getSemester(db: DbClient, semesterId: string): Promise<Semester | null> {
  const { data, error } = await db.from("semesters").select("*").eq("id", semesterId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

// ---------------------------------------------------------------------------
// Admin catalog writers (Phase 32).
//
// These are the ONLY academic write functions. They run with the caller's
// RLS-scoped client: the Phase 32 admin-only INSERT/UPDATE policies authorize
// them, so a non-admin caller changes nothing (RLS matches no rows). Callers
// (admin server actions) also prove `requireAdminActor()` first — two layers.
//
// There is no delete function on purpose: academic rows are archived
// (is_active = false), never hard-deleted, because student/content rows
// reference them with ON DELETE RESTRICT.
// ---------------------------------------------------------------------------

// -- Schemes --

export async function createScheme(
  db: DbClient,
  input: { name: string; year: number | null; isActive?: boolean }
): Promise<Scheme> {
  const { data, error } = await db
    .from("schemes")
    .insert({ name: input.name, year: input.year, is_active: input.isActive ?? true })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function updateScheme(
  db: DbClient,
  schemeId: string,
  patch: { name?: string; year?: number | null; is_active?: boolean }
): Promise<Scheme | null> {
  const { data, error } = await db.from("schemes").update(patch).eq("id", schemeId).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

// -- Branches --

export async function createBranch(
  db: DbClient,
  input: { name: string; code: string; isActive?: boolean }
): Promise<Branch> {
  const { data, error } = await db
    .from("branches")
    .insert({ name: input.name, code: input.code, is_active: input.isActive ?? true })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function updateBranch(
  db: DbClient,
  branchId: string,
  patch: { name?: string; code?: string; is_active?: boolean }
): Promise<Branch | null> {
  const { data, error } = await db.from("branches").update(patch).eq("id", branchId).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

// -- Semesters --

/** All semesters for a (scheme, branch) INCLUDING inactive — admin management only. */
export async function listSemestersForAdmin(
  db: DbClient,
  params: { schemeId: string; branchId: string }
): Promise<Semester[]> {
  const { data, error } = await db
    .from("semesters")
    .select("*")
    .eq("scheme_id", params.schemeId)
    .eq("branch_id", params.branchId)
    .order("number");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function createSemester(
  db: DbClient,
  input: { schemeId: string; branchId: string; number: number; isActive?: boolean }
): Promise<Semester> {
  const { data, error } = await db
    .from("semesters")
    .insert({ scheme_id: input.schemeId, branch_id: input.branchId, number: input.number, is_active: input.isActive ?? true })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function updateSemester(
  db: DbClient,
  semesterId: string,
  patch: { number?: number; is_active?: boolean }
): Promise<Semester | null> {
  const { data, error } = await db.from("semesters").update(patch).eq("id", semesterId).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

// -- Subjects --

/** All subjects in a semester INCLUDING inactive — admin management only. */
export async function listSubjectsForAdmin(
  db: DbClient,
  params: { semesterId: string }
): Promise<Subject[]> {
  const { data, error } = await db
    .from("subjects")
    .select("*")
    .eq("semester_id", params.semesterId)
    .order("code", { nullsFirst: false })
    .order("name");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function createSubject(
  db: DbClient,
  input: {
    schemeId: string;
    branchId: string;
    semesterId: string;
    name: string;
    code: string | null;
    credits: number | null;
    isActive?: boolean;
  }
): Promise<Subject> {
  const { data, error } = await db
    .from("subjects")
    .insert({
      scheme_id: input.schemeId,
      branch_id: input.branchId,
      semester_id: input.semesterId,
      name: input.name,
      code: input.code,
      credits: input.credits,
      is_active: input.isActive ?? true,
    })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function updateSubject(
  db: DbClient,
  subjectId: string,
  patch: { name?: string; code?: string | null; credits?: number | null; is_active?: boolean }
): Promise<Subject | null> {
  const { data, error } = await db.from("subjects").update(patch).eq("id", subjectId).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

// -- Modules --

/** All modules in a subject INCLUDING inactive — admin management only. */
export async function listModulesForAdmin(
  db: DbClient,
  params: { subjectId: string }
): Promise<Module[]> {
  const { data, error } = await db.from("modules").select("*").eq("subject_id", params.subjectId).order("number");
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function createModule(
  db: DbClient,
  input: { subjectId: string; name: string; number: number; isActive?: boolean }
): Promise<Module> {
  const { data, error } = await db
    .from("modules")
    .insert({ subject_id: input.subjectId, name: input.name, number: input.number, is_active: input.isActive ?? true })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export async function updateModule(
  db: DbClient,
  moduleId: string,
  patch: { name?: string; number?: number; is_active?: boolean }
): Promise<Module | null> {
  const { data, error } = await db.from("modules").update(patch).eq("id", moduleId).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Atomically renumber a subject's modules (1..n) from an ordered id list. */
export async function reorderModules(db: DbClient, subjectId: string, orderedIds: string[]): Promise<void> {
  const { error } = await db.rpc("reorder_subject_modules", { p_subject_id: subjectId, p_ordered_ids: orderedIds });
  if (error) throw new DataError(error.message, error.code);
}

// ---------------------------------------------------------------------------
// Admin catalog delete (Phase 32 follow-up).
//
// Archive (is_active = false) remains the PRIMARY retire path. Delete is a
// narrow, dependency-aware action for genuinely disposable rows. Both helpers
// below go through admin-gated SECURITY-checked SQL functions
// (see supabase/migrations/20260918000003_academic_catalog_delete.sql):
//   * `academic_entity_dependents` returns real DB counts (never hardcoded);
//   * `delete_academic_entity` re-checks the counts transactionally and only
//     deletes when zero, so a delete can never destroy student/content data.
// ---------------------------------------------------------------------------

export type AcademicEntityKind = "scheme" | "branch" | "semester" | "subject" | "module";

export type AcademicDependent = { dependent: string; count: number };

/** Real dependency counts for a catalog entity. Empty array = safe to delete. */
export async function listAcademicDependents(
  db: DbClient,
  kind: AcademicEntityKind,
  id: string
): Promise<AcademicDependent[]> {
  const { data, error } = await db.rpc("academic_entity_dependents", { p_kind: kind, p_id: id });
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((r: { dependent: string; count: number | string }) => ({
    dependent: String(r.dependent),
    count: Number(r.count),
  }));
}

/** Delete a catalog entity. Raises (throws DataError) if any dependent exists. */
export async function deleteAcademicEntity(db: DbClient, kind: AcademicEntityKind, id: string): Promise<void> {
  const { error } = await db.rpc("delete_academic_entity", { p_kind: kind, p_id: id });
  if (error) throw new DataError(error.message, error.code);
}

/** Next available module number for a subject (max + 1, or 1 when empty). */
export async function nextModuleNumber(db: DbClient, subjectId: string): Promise<number> {
  const { data, error } = await db
    .from("modules")
    .select("number")
    .eq("subject_id", subjectId)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return (data?.number ?? 0) + 1;
}
