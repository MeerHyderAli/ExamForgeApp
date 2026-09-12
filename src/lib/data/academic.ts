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
