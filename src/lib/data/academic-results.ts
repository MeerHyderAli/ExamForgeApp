import "server-only";

import type { AcademicGrade } from "@/features/results/schemes";
import type { Scheme, Tables } from "@/types";
import type { Json } from "@/types/database";

import { DataError, type DbClient } from "./types";

/** Stored result provenance/status are intentionally narrow in Phase 24. */
export type AcademicResultSource = "MANUAL";
export type AcademicResultStatus = "RECORDED" | "SUPERSEDED";

export type AcademicResult = Omit<Tables<"academic_results">, "source" | "status"> & {
  source: AcademicResultSource;
  status: AcademicResultStatus;
};

export type AcademicResultSubject = Omit<Tables<"academic_result_subjects">, "grade"> & {
  grade: AcademicGrade;
};

export type ResultScheme = Pick<Scheme, "id" | "name" | "year">;

export interface AcademicResultWithSubjects extends AcademicResult {
  scheme: ResultScheme;
  subjects: AcademicResultSubject[];
}

export interface AcademicResultSubjectWrite {
  courseCode: string | null;
  courseName: string;
  credits: number;
  grade: AcademicGrade;
}

export interface AcademicResultWrite {
  schemeId: string;
  semesterNumber: number;
  subjects: readonly AcademicResultSubjectWrite[];
}

type ResultJoinRow = Tables<"academic_results"> & {
  schemes: ResultScheme | null;
  academic_result_subjects: Tables<"academic_result_subjects">[];
};

function toResult(row: ResultJoinRow): AcademicResultWithSubjects | null {
  // The inner reference is non-null at the database level. Retaining this
  // guard makes a damaged/incomplete deployment fail closed rather than
  // attaching a calculated rule to unknown reference data.
  if (!row.schemes) return null;
  const { schemes, academic_result_subjects, ...result } = row;
  return {
    ...result,
    source: result.source as AcademicResultSource,
    status: result.status as AcademicResultStatus,
    scheme: schemes,
    subjects: academic_result_subjects
      .map((subject) => ({ ...subject, grade: subject.grade as AcademicGrade }))
      .sort((a, b) => a.position - b.position),
  };
}

const RESULT_SELECT = "*, schemes(id,name,year), academic_result_subjects(*)";

/** Current private term records, newest edited first. RLS scopes ownership. */
export async function listAcademicResults(db: DbClient, userId: string): Promise<AcademicResultWithSubjects[]> {
  const { data, error } = await db
    .from("academic_results")
    .select(RESULT_SELECT)
    .eq("user_id", userId)
    .eq("status", "RECORDED")
    .order("updated_at", { ascending: false })
    .order("position", { referencedTable: "academic_result_subjects" });
  if (error) throw new DataError(error.message, error.code);
  return (data as unknown as ResultJoinRow[]).map(toResult).filter((row): row is AcademicResultWithSubjects => row !== null);
}

/** Owner-only detail; RLS makes a guessed/cross-user id indistinguishable from missing. */
export async function getAcademicResult(db: DbClient, resultId: string): Promise<AcademicResultWithSubjects | null> {
  const { data, error } = await db.from("academic_results").select(RESULT_SELECT).eq("id", resultId).eq("status", "RECORDED").maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? toResult(data as unknown as ResultJoinRow) : null;
}

/** Active scheme lookup through the caller's regular RLS-scoped client. */
export async function getAcademicScheme(db: DbClient, schemeId: string): Promise<ResultScheme | null> {
  const { data, error } = await db.from("schemes").select("id,name,year").eq("id", schemeId).eq("is_active", true).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

function rpcSubjects(subjects: readonly AcademicResultSubjectWrite[]): Json {
  return subjects.map((subject) => ({
    course_code: subject.courseCode,
    course_name: subject.courseName,
    credits: subject.credits,
    grade: subject.grade,
  }));
}

/**
 * Atomic parent + course-fact creation through a SECURITY INVOKER database
 * function. It derives ownership from auth.uid(), never a browser/user input.
 */
export async function createAcademicResult(db: DbClient, input: AcademicResultWrite): Promise<AcademicResult> {
  const { data, error } = await db.rpc("create_academic_result", {
    p_scheme_id: input.schemeId,
    p_semester_number: input.semesterNumber,
    p_subjects: rpcSubjects(input.subjects),
  });
  if (error) throw new DataError(error.message, error.code);
  return { ...data, source: data.source as AcademicResultSource, status: data.status as AcademicResultStatus };
}

/**
 * Atomic optimistic edit. A null result means an invalid/stale/other-user id;
 * callers intentionally return the same safe message for every case.
 */
export async function updateAcademicResult(
  db: DbClient,
  input: AcademicResultWrite & { resultId: string; expectedVersion: number }
): Promise<AcademicResult | null> {
  const { data, error } = await db.rpc("update_academic_result", {
    p_result_id: input.resultId,
    p_expected_version: input.expectedVersion,
    p_scheme_id: input.schemeId,
    p_semester_number: input.semesterNumber,
    p_subjects: rpcSubjects(input.subjects),
  });
  if (error) throw new DataError(error.message, error.code);
  // A composite PostgreSQL function returning NULL can be represented by
  // PostgREST as a row whose fields are all null. Treat it exactly like an
  // absent row so stale and cross-user edits remain indistinguishable.
  return data && data.id ? { ...data, source: data.source as AcademicResultSource, status: data.status as AcademicResultStatus } : null;
}

/** RLS-scoped delete. `false` deliberately hides missing vs other-user rows. */
export async function deleteAcademicResult(db: DbClient, resultId: string, expectedVersion: number): Promise<boolean> {
  const { data, error } = await db.from("academic_results").delete().eq("id", resultId).eq("status", "RECORDED").eq("version", expectedVersion).select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data?.length ?? 0) === 1;
}
