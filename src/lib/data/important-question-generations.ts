import "server-only";

import type { GenerationStatus, ImportantQuestionGeneration } from "@/types/important-question";

import { DataError, UNIQUE_VIOLATION, type DbClient } from "./types";

/**
 * Generation-run bookkeeping (Phase 11C). Admin-only table; nothing here is
 * ever exposed to students. Status transitions are conditional UPDATEs so
 * that the database, not the caller, decides whether a transition is valid.
 */

function cast(row: Record<string, unknown>): ImportantQuestionGeneration {
  return row as unknown as ImportantQuestionGeneration;
}

export interface CreateGenerationInput {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjectId: string;
  requestedBy: string;
  inputHash: string;
  promptVersion: string;
  syllabusDocumentCount: number;
  pyqDocumentCount: number;
}

/**
 * Create a run in `pending`. The partial unique index
 * (`iq_generations_one_active_per_subject_idx`) makes this fail with a
 * unique violation when another run for the subject is pending/processing;
 * that case is reported as `null` (→ `already_generating`).
 */
export async function createGeneration(db: DbClient, input: CreateGenerationInput): Promise<ImportantQuestionGeneration | null> {
  const { data, error } = await db
    .from("important_question_generations")
    .insert({
      scheme_id: input.schemeId,
      branch_id: input.branchId,
      semester_id: input.semesterId,
      subject_id: input.subjectId,
      requested_by: input.requestedBy,
      status: "pending" satisfies GenerationStatus,
      input_hash: input.inputHash,
      prompt_version: input.promptVersion,
      syllabus_document_count: input.syllabusDocumentCount,
      pyq_document_count: input.pyqDocumentCount,
      source_document_count: input.syllabusDocumentCount + input.pyqDocumentCount,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return null;
    throw new DataError(error.message, error.code);
  }
  return cast(data);
}

/** pending → processing. Returns false when the run was not pending. */
export async function markGenerationProcessing(db: DbClient, id: string): Promise<boolean> {
  const { data, error } = await db
    .from("important_question_generations")
    .update({ status: "processing" satisfies GenerationStatus })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data?.length ?? 0) === 1;
}

export async function markGenerationCompleted(
  db: DbClient,
  id: string,
  result: {
    modelProvider: string;
    modelName: string;
    questionCount: number;
    skippedDuplicateCount: number;
    analysisSummary: string | null;
  }
): Promise<boolean> {
  const { data, error } = await db
    .from("important_question_generations")
    .update({
      status: "completed" satisfies GenerationStatus,
      model_provider: result.modelProvider,
      model_name: result.modelName,
      question_count: result.questionCount,
      skipped_duplicate_count: result.skippedDuplicateCount,
      analysis_summary: result.analysisSummary,
      completed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "processing")
    .select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data?.length ?? 0) === 1;
}

/** Any non-terminal state → failed, with a SAFE error code only. */
export async function markGenerationFailed(
  db: DbClient,
  id: string,
  errorCode: string,
  meta: { modelProvider?: string | null; modelName?: string | null } = {}
): Promise<void> {
  const { error } = await db
    .from("important_question_generations")
    .update({
      status: "failed" satisfies GenerationStatus,
      error_code: errorCode.slice(0, 64),
      model_provider: meta.modelProvider ?? null,
      model_name: meta.modelName ?? null,
      completed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["pending", "processing"]);
  if (error) throw new DataError(error.message, error.code);
}

export async function getGenerationById(db: DbClient, id: string): Promise<ImportantQuestionGeneration | null> {
  const { data, error } = await db.from("important_question_generations").select("*").eq("id", id).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/** Latest COMPLETED run for the same subject + input hash (identical-generation detection). */
export async function findCompletedGenerationByHash(
  db: DbClient,
  subjectId: string,
  inputHash: string
): Promise<ImportantQuestionGeneration | null> {
  const { data, error } = await db
    .from("important_question_generations")
    .select("*")
    .eq("subject_id", subjectId)
    .eq("input_hash", inputHash)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/** Currently active (pending/processing) run for a subject, if any. */
export async function findActiveGenerationForSubject(db: DbClient, subjectId: string): Promise<ImportantQuestionGeneration | null> {
  const { data, error } = await db
    .from("important_question_generations")
    .select("*")
    .eq("subject_id", subjectId)
    .in("status", ["pending", "processing"])
    .limit(1)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

export async function listGenerationsForSubject(db: DbClient, subjectId: string, limit = 20): Promise<ImportantQuestionGeneration[]> {
  const { data, error } = await db
    .from("important_question_generations")
    .select("*")
    .eq("subject_id", subjectId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map(cast);
}
