import "server-only";

import type {
  DocumentSource,
  DocumentSourceInsert,
  DocumentSourceWithSubject,
  DocumentStatus,
  DocumentType,
} from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * Admin document metadata (Phase 11A). Bytes live in object storage; these
 * rows are the catalogue. RLS admits admins only, so a student's client
 * simply sees nothing / cannot write — the data layer never bypasses that.
 */

type Row = DocumentSource;

function cast<T extends { document_type: string; status: string; exam_month: string | null }>(row: T) {
  return row as unknown as Omit<T, "document_type" | "status" | "exam_month"> & Row;
}

const WITH_SUBJECT = "*, subject:subjects(*)";

export async function createDocumentSource(db: DbClient, input: DocumentSourceInsert): Promise<DocumentSource> {
  const { data, error } = await db.from("document_sources").insert(input).select().single();
  if (error) throw new DataError(error.message, error.code);
  return cast(data);
}

export async function getDocumentById(db: DbClient, id: string): Promise<DocumentSourceWithSubject | null> {
  const { data, error } = await db.from("document_sources").select(WITH_SUBJECT).eq("id", id).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/** Exact-duplicate probe used before uploading bytes. */
export async function findDocumentByChecksum(
  db: DbClient,
  params: { subjectId: string; checksum: string }
): Promise<DocumentSource | null> {
  const { data, error } = await db
    .from("document_sources")
    .select("*")
    .eq("subject_id", params.subjectId)
    .eq("checksum", params.checksum)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/** Metadata-duplicate probe: one question paper per (subject, year, month). */
export async function findQuestionPaperForSession(
  db: DbClient,
  params: { subjectId: string; examYear: number; examMonth: string }
): Promise<DocumentSource | null> {
  const { data, error } = await db
    .from("document_sources")
    .select("*")
    .eq("subject_id", params.subjectId)
    .eq("document_type", "question_paper")
    .eq("exam_year", params.examYear)
    .eq("exam_month", params.examMonth)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

export interface DocumentFilters {
  subjectId?: string;
  /** Used when no subject is chosen: restricts to the subjects of one semester. */
  semesterId?: string;
  documentType?: DocumentType;
  status?: DocumentStatus;
}

export async function listDocuments(
  db: DbClient,
  filters: DocumentFilters = {},
  options: { limit?: number } = {}
): Promise<DocumentSourceWithSubject[]> {
  let query = db
    .from("document_sources")
    .select(WITH_SUBJECT)
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 200);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  else if (filters.semesterId) {
    const { data: subjects, error } = await db.from("subjects").select("id").eq("semester_id", filters.semesterId);
    if (error) throw new DataError(error.message, error.code);
    if (subjects.length === 0) return [];
    query = query.in(
      "subject_id",
      subjects.map((s) => s.id)
    );
  }
  if (filters.documentType) query = query.eq("document_type", filters.documentType);
  if (filters.status) query = query.eq("status", filters.status);
  const { data, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return data.map(cast);
}

export async function listRecentDocuments(db: DbClient, limit = 5): Promise<DocumentSourceWithSubject[]> {
  return listDocuments(db, {}, { limit });
}

export async function deleteDocumentSource(db: DbClient, id: string): Promise<boolean> {
  const { data, error } = await db.from("document_sources").delete().eq("id", id).select("id");
  if (error) throw new DataError(error.message, error.code);
  return data.length > 0;
}

export interface AdminDocumentStats {
  total: number;
  syllabus: number;
  questionPapers: number;
  /** Anything not finished: extracting / extracted / analyzing, plus failed. */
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
  const [total, syllabus, questionPapers, processing, failed] = await Promise.all([
    countDocuments(db, (q) => q),
    countDocuments(db, (q) => q.eq("document_type", "syllabus")),
    countDocuments(db, (q) => q.eq("document_type", "question_paper")),
    countDocuments(db, (q) => q.in("status", ["extracting", "extracted", "analyzing"])),
    countDocuments(db, (q) => q.eq("status", "failed")),
  ]);
  return { total, syllabus, questionPapers, processing, failed };
}
