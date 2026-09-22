import "server-only";

import type { Branch, PyqAnalyticsRow, PyqCollection, PyqExtractionJob, PyqFile, PyqFilterCount, PyqQuestion, PyqQuestionAnalyticsRow, StudentPyqCollection, StudentPyqFile } from "@/types";

import { DataError, type DbClient } from "./types";

export type PyqCollectionWithBranch = PyqCollection & {
  branch: Branch | null;
  file_count: number;
  published_file_count: number;
};

export type PyqFileWithAcademic = PyqFile & {
  scheme: { id: string; name: string; year: number | null; is_active: boolean } | null;
  semester: { id: string; number: number; scheme_id: string; branch_id: string; is_active: boolean } | null;
  subject: { id: string; name: string; code: string | null; scheme_id: string; branch_id: string; semester_id: string; is_active: boolean } | null;
};

function fail(error: { message: string; code?: string } | null): never {
  throw new DataError(error?.message ?? "Database request failed", error?.code);
}

export async function listPyqCollectionsForAdmin(db: DbClient): Promise<PyqCollectionWithBranch[]> {
  const { data, error } = await db
    .from("pyq_collections")
    .select("*, branch:branches(*), files:pyq_files(id,publication_status)")
    .order("exam_year", { ascending: false })
    .order("exam_session")
    .order("created_at", { ascending: false });
  if (error) fail(error);
  return (data ?? []).map((row) => {
    const files = Array.isArray((row as { files?: unknown }).files) ? ((row as { files: { publication_status: string }[] }).files) : [];
    const { files: _files, ...rest } = row as typeof row & { files?: unknown };
    void _files;
    return {
      ...(rest as PyqCollection & { branch: Branch | null }),
      file_count: files.length,
      published_file_count: files.filter((f) => f.publication_status === "published").length,
    };
  });
}

export async function getPyqCollectionById(db: DbClient, id: string): Promise<PyqCollectionWithBranch | null> {
  const { data, error } = await db
    .from("pyq_collections")
    .select("*, branch:branches(*), files:pyq_files(id,publication_status)")
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  const files = Array.isArray((data as { files?: unknown }).files) ? ((data as { files: { publication_status: string }[] }).files) : [];
  const { files: _files, ...rest } = data as typeof data & { files?: unknown };
  void _files;
  return {
    ...(rest as PyqCollection & { branch: Branch | null }),
    file_count: files.length,
    published_file_count: files.filter((f) => f.publication_status === "published").length,
  };
}

export async function createPyqCollection(db: DbClient, input: {
  id?: string;
  branch_id: string;
  exam_year: number;
  exam_session: string;
  title: string;
  description: string | null;
  created_by: string;
}): Promise<PyqCollection> {
  const { data, error } = await db.from("pyq_collections").insert(input).select("*").single();
  if (error) fail(error);
  return data;
}

export async function updatePyqCollection(db: DbClient, id: string, patch: Partial<Pick<PyqCollection, "title" | "description" | "publication_status">>): Promise<PyqCollection | null> {
  const { data, error } = await db.from("pyq_collections").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function listPyqFilesForAdmin(db: DbClient, collectionId: string): Promise<PyqFileWithAcademic[]> {
  const { data, error } = await db
    .from("pyq_files")
    .select("*, scheme:schemes(id,name,year,is_active), semester:semesters(id,number,scheme_id,branch_id,is_active), subject:subjects(id,name,code,scheme_id,branch_id,semester_id,is_active)")
    .eq("collection_id", collectionId)
    .order("created_at", { ascending: false });
  if (error) fail(error);
  return (data ?? []) as PyqFileWithAcademic[];
}

export async function getPyqFileForAdmin(db: DbClient, id: string): Promise<PyqFileWithAcademic | null> {
  const { data, error } = await db
    .from("pyq_files")
    .select("*, scheme:schemes(id,name,year,is_active), semester:semesters(id,number,scheme_id,branch_id,is_active), subject:subjects(id,name,code,scheme_id,branch_id,semester_id,is_active)")
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error);
  return (data ?? null) as PyqFileWithAcademic | null;
}

export async function findPyqFileByChecksum(db: DbClient, params: { collectionId: string; checksum: string }): Promise<Pick<PyqFile, "id"> | null> {
  const { data, error } = await db
    .from("pyq_files")
    .select("id")
    .eq("collection_id", params.collectionId)
    .eq("checksum", params.checksum)
    .maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function findPyqFileByOriginalFilename(db: DbClient, params: { collectionId: string; originalFilename: string }): Promise<Pick<PyqFile, "id"> | null> {
  const { data, error } = await db
    .from("pyq_files")
    .select("id")
    .eq("collection_id", params.collectionId)
    .ilike("original_filename", params.originalFilename)
    .maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function createPyqFile(db: DbClient, input: {
  id: string;
  collection_id: string;
  original_filename: string;
  title: string | null;
  storage_provider: "r2";
  storage_key: string;
  mime_type: "application/pdf";
  file_size: number;
  checksum: string;
  publication_status?: "draft" | "published" | "archived";
  subject_code?: string | null;
  uploaded_by: string;
}): Promise<PyqFile> {
  const { data, error } = await db.from("pyq_files").insert(input).select("*").single();
  if (error) fail(error);
  return data;
}

export async function updatePyqFile(db: DbClient, id: string, patch: Partial<Pick<PyqFile, "title" | "description" | "source_name" | "subject_code" | "scheme_id" | "semester_id" | "subject_id" | "publication_status">>): Promise<PyqFile | null> {
  const { data, error } = await db.from("pyq_files").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function listPyqDependents(db: DbClient, params: { kind: "collection" | "file"; id: string }): Promise<{ dependent: string; count: number }[]> {
  const { data, error } = await db.rpc("pyq_entity_dependents", { p_kind: params.kind, p_id: params.id });
  if (error) fail(error);
  return data ?? [];
}

export async function deletePyqCollection(db: DbClient, id: string): Promise<void> {
  const { error } = await db.rpc("delete_pyq_collection", { p_collection_id: id });
  if (error) fail(error);
}

export async function deletePyqFileRow(db: DbClient, id: string): Promise<{ storage_key: string; original_filename: string } | null> {
  const { data, error } = await db.rpc("delete_pyq_file", { p_file_id: id });
  if (error) fail(error);
  return data?.[0] ?? null;
}

export async function getPyqExtractionJobForAdmin(db: DbClient, fileId: string): Promise<PyqExtractionJob | null> {
  const { data, error } = await db.from("pyq_extraction_jobs").select("*").eq("pyq_file_id", fileId).maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function listPyqExtractionJobsForAdmin(db: DbClient, fileIds: string[]): Promise<PyqExtractionJob[]> {
  if (fileIds.length === 0) return [];
  const { data, error } = await db.from("pyq_extraction_jobs").select("*").in("pyq_file_id", fileIds);
  if (error) fail(error);
  return data ?? [];
}

export async function upsertPyqExtractionJobProcessing(db: DbClient, params: { fileId: string; attemptCount: number; extractorVersion: string; sourceChecksum: string | null }): Promise<PyqExtractionJob> {
  const { data, error } = await db.from("pyq_extraction_jobs").upsert({
    pyq_file_id: params.fileId,
    status: "PROCESSING",
    attempt_count: params.attemptCount,
    started_at: new Date().toISOString(),
    completed_at: null,
    error_code: null,
    error_message: null,
    extractor_version: params.extractorVersion,
    source_checksum: params.sourceChecksum,
  }, { onConflict: "pyq_file_id" }).select("*").single();
  if (error) fail(error);
  return data;
}

export async function finishPyqExtractionJob(db: DbClient, id: string, patch: Pick<PyqExtractionJob, "status" | "error_code" | "error_message" | "source_checksum">): Promise<PyqExtractionJob> {
  const { data, error } = await db.from("pyq_extraction_jobs").update({ ...patch, completed_at: new Date().toISOString() }).eq("id", id).select("*").single();
  if (error) fail(error);
  return data;
}

export async function replacePyqQuestionsForAdmin(db: DbClient, params: { fileId: string; jobId: string; questions: Omit<PyqQuestion, "id" | "created_at" | "updated_at">[] }): Promise<PyqQuestion[]> {
  const { error: deleteError } = await db.from("pyq_questions").delete().eq("pyq_file_id", params.fileId);
  if (deleteError) fail(deleteError);
  if (params.questions.length === 0) return [];
  const { data, error } = await db.from("pyq_questions").insert(params.questions).select("*");
  if (error) fail(error);
  return data ?? [];
}

export async function listPyqQuestionsForAdmin(db: DbClient, fileIds: string[]): Promise<PyqQuestion[]> {
  if (fileIds.length === 0) return [];
  const { data, error } = await db.from("pyq_questions").select("*").in("pyq_file_id", fileIds).order("question_number").order("question_label");
  if (error) fail(error);
  return data ?? [];
}

export async function updatePyqQuestionForAdmin(db: DbClient, id: string, patch: Partial<Pick<PyqQuestion, "question_number" | "section" | "question_label" | "question_text" | "marks" | "page_start" | "page_end" | "extraction_state" | "source_text_hash">>): Promise<PyqQuestion | null> {
  const { data, error } = await db.from("pyq_questions").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function listStudentPyqQuestionAnalytics(db: DbClient, filters: Pick<StudentPyqFilters, "branchId" | "schemeId" | "semesterId" | "subjectId">): Promise<PyqQuestionAnalyticsRow[]> {
  const { data, error } = await db.rpc("get_student_pyq_question_analytics", {
    p_branch_id: filters.branchId ?? null,
    p_scheme_id: filters.schemeId ?? null,
    p_semester_id: filters.semesterId ?? null,
    p_subject_id: filters.subjectId ?? null,
  });
  if (error) fail(error);
  return data ?? [];
}

export interface StudentPyqFilters {
  branchId?: string | null;
  examYear?: number | null;
  examSession?: string | null;
  schemeId?: string | null;
  semesterId?: string | null;
  subjectId?: string | null;
  subjectCode?: string | null;
  collectionId?: string | null;
}

export async function listPublishedPyqCollections(
  db: DbClient,
  filters: Pick<StudentPyqFilters, "branchId" | "examYear" | "examSession">,
  page: { offset: number; limit: number }
): Promise<{ items: StudentPyqCollection[]; total: number }> {
  let q = db.from("student_pyq_collections").select("*", { count: "exact" });
  if (filters.branchId) q = q.eq("branch_id", filters.branchId);
  if (filters.examYear) q = q.eq("exam_year", filters.examYear);
  if (filters.examSession) q = q.eq("exam_session", filters.examSession);
  const { data, error, count } = await q
    .order("exam_year", { ascending: false })
    .order("exam_session")
    .range(page.offset, page.offset + page.limit - 1);
  if (error) fail(error);
  return { items: data ?? [], total: count ?? data?.length ?? 0 };
}

export async function listPublishedPyqFiles(
  db: DbClient,
  filters: StudentPyqFilters,
  page: { offset: number; limit: number }
): Promise<{ items: StudentPyqFile[]; total: number }> {
  let q = db.from("student_pyq_files").select("*", { count: "exact" });
  if (filters.collectionId) q = q.eq("collection_id", filters.collectionId);
  if (filters.branchId) q = q.eq("branch_id", filters.branchId);
  if (filters.examYear) q = q.eq("exam_year", filters.examYear);
  if (filters.examSession) q = q.eq("exam_session", filters.examSession);
  if (filters.schemeId) q = q.eq("scheme_id", filters.schemeId);
  if (filters.semesterId) q = q.eq("semester_id", filters.semesterId);
  if (filters.subjectId) q = q.eq("subject_id", filters.subjectId);
  if (filters.subjectCode) q = q.ilike("subject_code", filters.subjectCode.trim());
  const { data, error, count } = await q
    .order("exam_year", { ascending: false })
    .order("created_at", { ascending: false })
    .range(page.offset, page.offset + page.limit - 1);
  if (error) fail(error);
  return { items: data ?? [], total: count ?? data?.length ?? 0 };
}

export async function listPyqFilterCounts(db: DbClient, filters: StudentPyqFilters): Promise<PyqFilterCount[]> {
  const { data, error } = await db.rpc("get_student_pyq_filter_counts", {
    p_branch_id: filters.branchId ?? null,
    p_exam_year: filters.examYear ?? null,
    p_exam_session: filters.examSession ?? null,
    p_scheme_id: filters.schemeId ?? null,
    p_semester_id: filters.semesterId ?? null,
    p_subject_id: filters.subjectId ?? null,
    p_subject_code: filters.subjectCode ?? null,
  });
  if (error) fail(error);
  return data ?? [];
}

export async function listStudentPyqAnalytics(db: DbClient, filters: Pick<StudentPyqFilters, "branchId" | "schemeId" | "semesterId" | "subjectId">): Promise<PyqAnalyticsRow[]> {
  const { data, error } = await db.rpc("get_student_pyq_analytics", {
    p_branch_id: filters.branchId ?? null,
    p_scheme_id: filters.schemeId ?? null,
    p_semester_id: filters.semesterId ?? null,
    p_subject_id: filters.subjectId ?? null,
  });
  if (error) fail(error);
  return data ?? [];
}

export async function listAdminPyqAnalytics(db: DbClient): Promise<PyqAnalyticsRow[]> {
  const { data, error } = await db.rpc("get_admin_pyq_analytics", {});
  if (error) fail(error);
  return data ?? [];
}

export async function countPublishedPyqFiles(db: DbClient, filters: StudentPyqFilters): Promise<number> {
  let q = db.from("student_pyq_files").select("id", { count: "exact", head: true });
  if (filters.collectionId) q = q.eq("collection_id", filters.collectionId);
  if (filters.branchId) q = q.eq("branch_id", filters.branchId);
  if (filters.examYear) q = q.eq("exam_year", filters.examYear);
  if (filters.examSession) q = q.eq("exam_session", filters.examSession);
  if (filters.schemeId) q = q.eq("scheme_id", filters.schemeId);
  if (filters.semesterId) q = q.eq("semester_id", filters.semesterId);
  if (filters.subjectId) q = q.eq("subject_id", filters.subjectId);
  if (filters.subjectCode) q = q.ilike("subject_code", filters.subjectCode.trim());
  const { error, count } = await q;
  if (error) fail(error);
  return count ?? 0;
}

export async function getPublishedPyqFile(db: DbClient, id: string): Promise<StudentPyqFile | null> {
  const { data, error } = await db.from("student_pyq_files").select("*").eq("id", id).maybeSingle();
  if (error) fail(error);
  return data ?? null;
}

export async function listRelatedPublishedPyqFiles(db: DbClient, file: StudentPyqFile, limit = 6): Promise<StudentPyqFile[]> {
  const seen = new Set<string>([file.id]);
  const related: StudentPyqFile[] = [];
  function append(rows: StudentPyqFile[] | null) {
    for (const row of rows ?? []) {
      if (related.length >= limit) break;
      if (!seen.has(row.id)) {
        seen.add(row.id);
        related.push(row);
      }
    }
  }

  if (file.subject_id && related.length < limit) {
    const { data, error } = await db.from("student_pyq_files")
      .select("*")
      .eq("subject_id", file.subject_id)
      .neq("id", file.id)
      .order("exam_year", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit - related.length);
    if (error) fail(error);
    append(data as StudentPyqFile[] | null);
  }

  if (file.semester_id && related.length < limit) {
    const { data, error } = await db.from("student_pyq_files")
      .select("*")
      .eq("semester_id", file.semester_id)
      .eq("branch_id", file.branch_id)
      .neq("id", file.id)
      .order("exam_year", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit - related.length);
    if (error) fail(error);
    append(data as StudentPyqFile[] | null);
  }

  if (related.length < limit) {
    const { data, error } = await db.from("student_pyq_files")
      .select("*")
      .eq("branch_id", file.branch_id)
      .eq("exam_session", file.exam_session)
      .gte("exam_year", file.exam_year - 2)
      .lte("exam_year", file.exam_year + 2)
      .neq("id", file.id)
      .order("exam_year", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit - related.length);
    if (error) fail(error);
    append(data as StudentPyqFile[] | null);
  }

  return related;
}

export async function getStudentPyqFileStorageKey(db: DbClient, id: string): Promise<string | null> {
  const { data, error } = await db.rpc("get_student_pyq_file_key", { p_file_id: id });
  if (error) fail(error);
  return data ?? null;
}
