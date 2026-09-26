import "server-only";

import type { Profile } from "@/types/user";
import {
  DOCUMENT_TYPES,
  RESOURCE_ACCESS_LEVELS,
  SOURCE_TYPES,
  type DocumentType,
  type ResourceAccess,
  type SourceType,
  type StudentDocumentRow,
  type StudentSafeDocument,
} from "@/types/document";

import { DataError, type DbClient } from "./types";

/**
 * Student-facing document reads (Phase 11A.1 — Student Corner foundation).
 *
 * Deliberately separate from the admin functions in `./documents.ts`:
 *  - reads go through the `student_documents` view, which only contains
 *    student-safe columns and only returns PUBLISHED rows inside the caller's
 *    own scheme/branch/semester (enforced by the database, not by us);
 *  - on top of that, every query here pins the scope from the server-loaded
 *    profile. The client never supplies scope — it can only narrow further
 *    by type / subject / module.
 *
 * Nothing in this module can reach admin_notes, storage keys, drafts or
 * archived documents: those columns/rows do not exist in the view.
 */

/** Profile fields the scoping needs — always taken from the server-side profile. */
export type StudentScope = Pick<Profile, "scheme_id" | "branch_id" | "semester_id">;

export interface StudentDocumentFilters {
  documentType?: DocumentType;
  /** Restrict to one subject. */
  subjectId?: string;
  /**
   * When `subjectId` is set: also return semester-wide documents
   * (`subject_id IS NULL`, e.g. the syllabus). Callers can tell them apart
   * through `subject_id === null` on each row. Default false.
   */
  includeSemesterWide?: boolean;
  /** Restrict to one module (implies its subject; supply `subjectId` too). */
  moduleId?: string;
  limit?: number;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

function scopeIsComplete(
  scope: StudentScope
): scope is { scheme_id: string; branch_id: string; semester_id: string } {
  return Boolean(scope.scheme_id && scope.branch_id && scope.semester_id);
}

function normalise(row: StudentDocumentRow): StudentSafeDocument {
  // The view is typed loosely (text columns); narrow to the app unions.
  const document_type = (DOCUMENT_TYPES as readonly string[]).includes(row.document_type)
    ? (row.document_type as DocumentType)
    : ("syllabus" as DocumentType);
  const source_type = (SOURCE_TYPES as readonly string[]).includes(row.source_type)
    ? (row.source_type as SourceType)
    : ("unknown" as SourceType);
  const resource_access = (RESOURCE_ACCESS_LEVELS as readonly string[]).includes(row.resource_access)
    ? (row.resource_access as ResourceAccess)
    : ("CORE" as ResourceAccess);
  return { ...row, document_type, source_type, resource_access };
}

/**
 * Published documents visible to the given student profile.
 *
 * Returns `[]` for a profile without a complete academic scope (the guard
 * normally prevents that, but we never widen a query to compensate).
 */
export async function listPublishedDocumentsForProfile(
  db: DbClient,
  scope: StudentScope,
  filters: StudentDocumentFilters = {}
): Promise<StudentSafeDocument[]> {
  if (!scopeIsComplete(scope)) return [];

  const limit = Math.min(Math.max(filters.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  let query = db
    .from("student_documents")
    .select("*")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id);
  if (filters.documentType) query = query.eq("document_type", filters.documentType);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);

  if (filters.subjectId) {
    if (filters.includeSemesterWide) {
      // Two queries instead of PostgREST `or` — keeps the filter explicit and
      // lets callers distinguish semester-wide rows (subject_id === null).
      const [subjectRows, semesterRows] = await Promise.all([
        query.eq("subject_id", filters.subjectId).order("created_at", { ascending: false }).limit(limit),
        (() => {
          let semesterQuery = db
            .from("student_documents")
            .select("*")
            .eq("scheme_id", scope.scheme_id)
            .eq("branch_id", scope.branch_id)
            .eq("semester_id", scope.semester_id)
            .is("subject_id", null);
          if (filters.documentType) semesterQuery = semesterQuery.eq("document_type", filters.documentType);
          if (filters.moduleId) semesterQuery = semesterQuery.eq("module_id", filters.moduleId);
          return semesterQuery.order("created_at", { ascending: false }).limit(limit);
        })(),
      ]);
      if (subjectRows.error) throw new DataError(subjectRows.error.message, subjectRows.error.code);
      if (semesterRows.error) throw new DataError(semesterRows.error.message, semesterRows.error.code);
      let semesterWide = semesterRows.data ?? [];
      if (filters.moduleId) semesterWide = []; // a module always belongs to a subject
      return [...(subjectRows.data ?? []), ...semesterWide]
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .slice(0, limit)
        .map(normalise);
    }
    query = query.eq("subject_id", filters.subjectId);
  }

  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map(normalise);
}

/** Count published, entitled, student-visible documents without returning rows. */
export async function countPublishedDocumentsForProfile(
  db: DbClient,
  scope: StudentScope,
  filters: Omit<StudentDocumentFilters, "limit"> = {}
): Promise<number> {
  if (!scopeIsComplete(scope)) return 0;

  const base = () => {
    let query = db
      .from("student_documents")
      .select("id", { count: "exact", head: true })
      .eq("scheme_id", scope.scheme_id)
      .eq("branch_id", scope.branch_id)
      .eq("semester_id", scope.semester_id);
    if (filters.documentType) query = query.eq("document_type", filters.documentType);
    if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
    return query;
  };

  if (filters.subjectId && filters.includeSemesterWide && !filters.moduleId) {
    const [subjectRows, semesterRows] = await Promise.all([
      base().eq("subject_id", filters.subjectId),
      base().is("subject_id", null),
    ]);
    if (subjectRows.error) throw new DataError(subjectRows.error.message, subjectRows.error.code);
    if (semesterRows.error) throw new DataError(semesterRows.error.message, semesterRows.error.code);
    return (subjectRows.count ?? 0) + (semesterRows.count ?? 0);
  }

  let query = base();
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  const { count, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}

/**
 * One published document by id, or `null` when it does not exist, is not
 * published, or lies outside the student's scope — indistinguishable on
 * purpose (no ID probing).
 */
export async function getPublishedDocumentForProfile(
  db: DbClient,
  scope: StudentScope,
  id: string
): Promise<StudentSafeDocument | null> {
  if (!scopeIsComplete(scope)) return null;
  const { data, error } = await db
    .from("student_documents")
    .select("*")
    .eq("id", id)
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? normalise(data) : null;
}

/**
 * Storage key of a published, in-scope document — resolved by the database
 * (`get_student_document_key`, which re-applies the same rule against the
 * caller's profile). `null` in every "not allowed" case. Server-only input
 * for presigning; never send the key to the client.
 */
export async function getStudentDocumentStorageKey(db: DbClient, id: string): Promise<string | null> {
  const { data, error } = await db.rpc("get_student_document_key", { doc_id: id });
  if (error) throw new DataError(error.message, error.code);
  return typeof data === "string" && data.length > 0 ? data : null;
}
