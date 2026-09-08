import "server-only";

import type {
  DocumentSource,
  DocumentSourceInsert,
  DocumentSourceWithScope,
  DocumentType,
  ProcessingStatus,
  PublicationStatus,
  StudentSafeDocument,
} from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * Admin document metadata (Phase 11A / 11A.1). Bytes live in object
 * storage; these rows are the catalogue. RLS admits admins only, so a
 * student's client simply sees nothing / cannot write — the data layer
 * never bypasses that. There is no delete: documents are archived.
 */

type Row = DocumentSource;

/** The DB stores CHECK-constrained text; narrow to the typed unions. */
function cast<T extends { document_type: string; publication_status: string; processing_status: string }>(row: T) {
  return row as unknown as Omit<T, keyof Row> & Row;
}

// Composite FKs add second relationships to subjects/modules, so PostgREST needs explicit hints.
const WITH_SCOPE = "*, subject:subjects!document_sources_subject_id_fkey(*), module:modules!document_sources_module_id_fkey(*)";

export async function createDocumentSource(db: DbClient, input: DocumentSourceInsert): Promise<DocumentSource> {
  const { data, error } = await db.from("document_sources").insert(input).select().single();
  if (error) throw new DataError(error.message, error.code);
  return cast(data);
}

export async function getDocumentById(db: DbClient, id: string): Promise<DocumentSourceWithScope | null> {
  const { data, error } = await db.from("document_sources").select(WITH_SCOPE).eq("id", id).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/**
 * Exact-duplicate probe used before uploading bytes: the same SHA-256 within
 * the same semester (any subject / module level) counts as a duplicate.
 * Rows whose hash is unknown (NULL) can never match.
 */
export async function findDocumentBySha256(
  db: DbClient,
  params: { semesterId: string; sha256: string }
): Promise<DocumentSource | null> {
  const { data, error } = await db
    .from("document_sources")
    .select("*")
    .eq("semester_id", params.semesterId)
    .eq("sha256", params.sha256)
    .limit(1)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

export interface DocumentFilters {
  schemeId?: string;
  branchId?: string;
  semesterId?: string;
  subjectId?: string;
  documentType?: DocumentType;
  publicationStatus?: PublicationStatus;
  processingStatus?: ProcessingStatus;
}

export async function listDocuments(
  db: DbClient,
  filters: DocumentFilters = {},
  options: { limit?: number } = {}
): Promise<DocumentSourceWithScope[]> {
  let query = db
    .from("document_sources")
    .select(WITH_SCOPE)
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 200);
  if (filters.schemeId) query = query.eq("scheme_id", filters.schemeId);
  if (filters.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters.semesterId) query = query.eq("semester_id", filters.semesterId);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.documentType) query = query.eq("document_type", filters.documentType);
  if (filters.publicationStatus) query = query.eq("publication_status", filters.publicationStatus);
  if (filters.processingStatus) query = query.eq("processing_status", filters.processingStatus);
  const { data, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return data.map(cast);
}

export async function listRecentDocuments(db: DbClient, limit = 5): Promise<DocumentSourceWithScope[]> {
  return listDocuments(db, {}, { limit });
}

/**
 * Lifecycle write. The caller validates the transition; the WHERE clause
 * re-checks the expected current status so a concurrent change cannot be
 * overwritten (returns null when nothing matched — not found, not permitted,
 * or already moved on).
 */
export async function updatePublicationStatus(
  db: DbClient,
  params: { id: string; from: PublicationStatus; to: PublicationStatus }
): Promise<DocumentSource | null> {
  const { data, error } = await db
    .from("document_sources")
    .update({ publication_status: params.to })
    .eq("id", params.id)
    .eq("publication_status", params.from)
    .select()
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/**
 * Strips every admin-only column. Any future student-facing query MUST go
 * through this (and add a `publication_status = 'published'` filter).
 */
export function toStudentSafeDocument(d: DocumentSource): StudentSafeDocument {
  return {
    id: d.id,
    scheme_id: d.scheme_id,
    branch_id: d.branch_id,
    semester_id: d.semester_id,
    subject_id: d.subject_id,
    module_id: d.module_id,
    document_type: d.document_type,
    title: d.title,
    description: d.description,
    mime_type: d.mime_type,
    exam_session: d.exam_session,
    exam_year: d.exam_year,
    source_type: d.source_type,
    source_name: d.source_name,
    publication_status: d.publication_status,
    created_at: d.created_at,
  };
}

export interface AdminDocumentStats {
  total: number;
  syllabus: number;
  pyq: number;
  importantQuestions: number;
  published: number;
  draft: number;
  archived: number;
  /** processing_status in (pending, processing). */
  processing: number;
  failed: number;
}

async function countDocuments(
  db: DbClient,
  apply: (q: ReturnType<ReturnType<DbClient["from"]>["select"]>) => typeof q
): Promise<number> {
  const base = db.from("document_sources").select("*", { count: "exact", head: true });
  const { count, error } = await apply(base);
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}

export async function getAdminDocumentStats(db: DbClient): Promise<AdminDocumentStats> {
  const [total, syllabus, pyq, importantQuestions, published, draft, archived, processing, failed] = await Promise.all([
    countDocuments(db, (q) => q),
    countDocuments(db, (q) => q.eq("document_type", "syllabus")),
    countDocuments(db, (q) => q.eq("document_type", "pyq")),
    countDocuments(db, (q) => q.eq("document_type", "important_questions")),
    countDocuments(db, (q) => q.eq("publication_status", "published")),
    countDocuments(db, (q) => q.eq("publication_status", "draft")),
    countDocuments(db, (q) => q.eq("publication_status", "archived")),
    countDocuments(db, (q) => q.in("processing_status", ["pending", "processing"])),
    countDocuments(db, (q) => q.eq("processing_status", "failed")),
  ]);
  return { total, syllabus, pyq, importantQuestions, published, draft, archived, processing, failed };
}
