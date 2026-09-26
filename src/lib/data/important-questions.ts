import "server-only";

import type { Profile } from "@/types/user";
import {
  IMPORTANT_QUESTION_PRIORITIES,
  type ImportantQuestion,
  type ImportantQuestionInsert,
  type ImportantQuestionPriority,
  type ImportantQuestionSourceType,
  type ImportantQuestionWithScope,
  type StudentImportantQuestion,
  type StudentImportantQuestionRow,
} from "@/types/important-question";
import type { PublicationStatus } from "@/types/document";

import { DataError, type DbClient } from "./types";

/**
 * Important questions data access (Phase 11C).
 *
 * ADMIN functions read/write `important_questions` (RLS: admins only).
 * STUDENT functions read the `student_important_questions` view, which
 * only contains student-safe columns and only returns PUBLISHED rows inside
 * the caller's own scheme/branch/semester (enforced by the database). On
 * top of that every student query pins the scope from the server-loaded
 * profile; the client can only narrow further.
 */

const WITH_SCOPE = "*, subject:subjects!important_questions_subject_id_fkey(*), module:modules!important_questions_module_id_fkey(*)";

function cast(row: Record<string, unknown>): ImportantQuestionWithScope {
  return row as unknown as ImportantQuestionWithScope;
}

// ---------------------------------------------------------------- ADMIN

export interface AdminImportantQuestionFilters {
  schemeId?: string;
  branchId?: string;
  semesterId?: string;
  subjectId?: string;
  moduleId?: string;
  priority?: ImportantQuestionPriority;
  publicationStatus?: PublicationStatus;
  sourceType?: ImportantQuestionSourceType;
  generationRunId?: string;
  /** Case-insensitive substring match on the question text. */
  q?: string;
  limit?: number;
}

export async function listImportantQuestions(
  db: DbClient,
  filters: AdminImportantQuestionFilters = {}
): Promise<ImportantQuestionWithScope[]> {
  let query = db.from("important_questions").select(WITH_SCOPE);
  if (filters.schemeId) query = query.eq("scheme_id", filters.schemeId);
  if (filters.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters.semesterId) query = query.eq("semester_id", filters.semesterId);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.publicationStatus) query = query.eq("publication_status", filters.publicationStatus);
  if (filters.sourceType) query = query.eq("source_type", filters.sourceType);
  if (filters.generationRunId) query = query.eq("generation_run_id", filters.generationRunId);
  if (filters.q) query = query.ilike("question", `%${escapeLike(filters.q)}%`);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(filters.limit ?? 200, 1), 500));
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((r) => cast(r as unknown as Record<string, unknown>));
}

export async function getImportantQuestionById(db: DbClient, id: string): Promise<ImportantQuestionWithScope | null> {
  const { data, error } = await db.from("important_questions").select(WITH_SCOPE).eq("id", id).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data as unknown as Record<string, unknown>) : null;
}

export async function createImportantQuestion(db: DbClient, input: ImportantQuestionInsert): Promise<ImportantQuestion> {
  const { data, error } = await db.from("important_questions").insert(input).select("*").single();
  if (error) throw new DataError(error.message, error.code);
  return data as ImportantQuestion;
}

/** Insert many rows at once (generation persistence). Returns the created rows. */
export async function createImportantQuestions(db: DbClient, rows: ImportantQuestionInsert[]): Promise<ImportantQuestion[]> {
  if (rows.length === 0) return [];
  const { data, error } = await db.from("important_questions").insert(rows).select("*");
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []) as ImportantQuestion[];
}

export interface ImportantQuestionPatch {
  question?: string;
  marks?: number | null;
  priority?: ImportantQuestionPriority;
  module_id?: string;
  admin_notes?: string | null;
  publication_status?: PublicationStatus;
}

export async function updateImportantQuestion(db: DbClient, id: string, patch: ImportantQuestionPatch): Promise<ImportantQuestion | null> {
  const { data, error } = await db.from("important_questions").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return (data as ImportantQuestion | null) ?? null;
}

/** Set publication status for many ids at once; returns the ids actually updated. */
export async function setImportantQuestionsStatus(
  db: DbClient,
  ids: string[],
  status: PublicationStatus,
  /** Only rows currently in one of these states are changed. */
  from: readonly PublicationStatus[]
): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await db
    .from("important_questions")
    .update({ publication_status: status })
    .in("id", ids)
    .in("publication_status", [...from])
    .select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((r) => r.id);
}

/** Delete DRAFT rows only (RLS enforces it too). Returns the ids deleted. */
export async function deleteDraftImportantQuestions(db: DbClient, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await db
    .from("important_questions")
    .delete()
    .in("id", ids)
    .eq("publication_status", "draft")
    .select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((r) => r.id);
}

/** Active (non-archived) questions of one subject — used for duplicate checks before inserting generated rows. */
export async function listActiveQuestionsForSubject(
  db: DbClient,
  subjectId: string
): Promise<Pick<ImportantQuestion, "id" | "module_id" | "question" | "publication_status" | "source_type">[]> {
  const { data, error } = await db
    .from("important_questions")
    .select("id, module_id, question, publication_status, source_type")
    .eq("subject_id", subjectId)
    .neq("publication_status", "archived");
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []) as Pick<ImportantQuestion, "id" | "module_id" | "question" | "publication_status" | "source_type">[];
}

export interface AdminImportantQuestionStats {
  total: number;
  draft: number;
  published: number;
  archived: number;
}

export async function getAdminImportantQuestionStats(db: DbClient): Promise<AdminImportantQuestionStats> {
  const count = async (status?: PublicationStatus) => {
    let q = db.from("important_questions").select("id", { count: "exact", head: true });
    if (status) q = q.eq("publication_status", status);
    const { count: c, error } = await q;
    if (error) throw new DataError(error.message, error.code);
    return c ?? 0;
  };
  const [total, draft, published, archived] = await Promise.all([count(), count("draft"), count("published"), count("archived")]);
  return { total, draft, published, archived };
}

// -------------------------------------------------------------- STUDENT

export type StudentScope = Pick<Profile, "scheme_id" | "branch_id" | "semester_id">;

export interface StudentImportantQuestionFilters {
  subjectId?: string;
  moduleId?: string;
  priority?: ImportantQuestionPriority;
  marks?: number;
  limit?: number;
}

const STUDENT_DEFAULT_LIMIT = 300;
const STUDENT_MAX_LIMIT = 500;

function scopeIsComplete(scope: StudentScope): scope is { scheme_id: string; branch_id: string; semester_id: string } {
  return Boolean(scope.scheme_id && scope.branch_id && scope.semester_id);
}

function toStudentSafe(row: StudentImportantQuestionRow): StudentImportantQuestion {
  const priority = (IMPORTANT_QUESTION_PRIORITIES as readonly string[]).includes(row.priority)
    ? (row.priority as ImportantQuestionPriority)
    : "important";
  // Rebuild explicitly: only the whitelisted columns can ever be serialised.
  return {
    id: row.id,
    scheme_id: row.scheme_id,
    branch_id: row.branch_id,
    semester_id: row.semester_id,
    subject_id: row.subject_id,
    module_id: row.module_id,
    question: row.question,
    marks: row.marks,
    priority,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Published questions visible to the given student profile, ordered for
 * display (module → priority → oldest first, so numbering is stable).
 * Returns `[]` for a profile without a complete academic scope.
 */
export async function listPublishedQuestionsForProfile(
  db: DbClient,
  scope: StudentScope,
  filters: StudentImportantQuestionFilters = {}
): Promise<StudentImportantQuestion[]> {
  if (!scopeIsComplete(scope)) return [];
  const limit = Math.min(Math.max(filters.limit ?? STUDENT_DEFAULT_LIMIT, 1), STUDENT_MAX_LIMIT);
  let query = db
    .from("student_important_questions")
    .select("*")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.marks !== undefined) query = query.eq("marks", filters.marks);
  const { data, error } = await query.order("created_at", { ascending: true }).limit(limit);
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map(toStudentSafe);
}

/** Count published, student-visible important questions without returning question text. */
export async function countPublishedQuestionsForProfile(
  db: DbClient,
  scope: StudentScope,
  filters: Omit<StudentImportantQuestionFilters, "limit"> = {}
): Promise<number> {
  if (!scopeIsComplete(scope)) return 0;
  let query = db
    .from("student_important_questions")
    .select("id", { count: "exact", head: true })
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.marks !== undefined) query = query.eq("marks", filters.marks);
  const { count, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
