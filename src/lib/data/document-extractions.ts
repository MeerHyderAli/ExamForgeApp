import "server-only";

import type { DocumentExtraction, ExtractionMethod, ExtractionStatus, ProcessingStatus } from "@/types/document";

import { DataError, type DbClient } from "./types";

/**
 * Admin/internal data access for `document_extractions` (Phase 11B). RLS
 * makes every call admin-only; students never reach this table. One row
 * per document — writes are upserts keyed on `document_id`.
 */

function cast(row: Record<string, unknown>): DocumentExtraction {
  return row as unknown as DocumentExtraction;
}

export async function getExtractionByDocumentId(db: DbClient, documentId: string): Promise<DocumentExtraction | null> {
  const { data, error } = await db.from("document_extractions").select("*").eq("document_id", documentId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? cast(data) : null;
}

/** Extractions for several documents, keyed by document id (admin list badges / 11C batch reads). */
export async function listExtractionsByDocumentIds(db: DbClient, documentIds: string[]): Promise<Map<string, DocumentExtraction>> {
  if (documentIds.length === 0) return new Map();
  const { data, error } = await db.from("document_extractions").select("*").in("document_id", documentIds);
  if (error) throw new DataError(error.message, error.code);
  return new Map((data ?? []).map((r) => [r.document_id, cast(r)]));
}

/**
 * Atomic processing claim: pending|failed|ready → processing. Returns false
 * when the row was not in a claimable state (e.g. another request already
 * holds it) — this is the concurrency guard, enforced by the database, not
 * by UI state.
 */
export async function claimDocumentForProcessing(
  db: DbClient,
  documentId: string,
  from: readonly ProcessingStatus[]
): Promise<boolean> {
  const { data, error } = await db
    .from("document_sources")
    .update({ processing_status: "processing", error_message: null })
    .eq("id", documentId)
    .in("processing_status", [...from])
    .select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data?.length ?? 0) === 1;
}

export async function setDocumentProcessingStatus(
  db: DbClient,
  documentId: string,
  status: ProcessingStatus,
  errorMessage: string | null = null
): Promise<void> {
  const { error } = await db
    .from("document_sources")
    .update({ processing_status: status, error_message: status === "failed" ? errorMessage : null })
    .eq("id", documentId);
  if (error) throw new DataError(error.message, error.code);
}

export interface CompletedExtractionInput {
  documentId: string;
  method: ExtractionMethod;
  text: string;
  pageCount: number | null;
  ocrPages: number | null;
  characterCount: number;
  wordCount: number;
  qualityScore: number;
  sourceSha256: string | null;
  language?: string | null;
}

/** Upsert a completed extraction (reprocess replaces the previous result and clears any error). */
export async function saveCompletedExtraction(db: DbClient, input: CompletedExtractionInput): Promise<DocumentExtraction> {
  const { data, error } = await db
    .from("document_extractions")
    .upsert(
      {
        document_id: input.documentId,
        extraction_status: "completed" satisfies ExtractionStatus,
        extraction_method: input.method,
        extracted_text: input.text,
        page_count: input.pageCount,
        ocr_pages: input.ocrPages,
        character_count: input.characterCount,
        word_count: input.wordCount,
        text_quality_score: input.qualityScore,
        language: input.language ?? null,
        source_sha256: input.sourceSha256,
        error_code: null,
        error_message: null,
        processed_at: new Date().toISOString(),
      },
      { onConflict: "document_id" }
    )
    .select("*")
    .single();
  if (error) throw new DataError(error.message, error.code);
  return cast(data);
}

/** Record a failure. Keeps the previous text if one existed? No — a failed reprocess must not masquerade as current text. */
export async function saveFailedExtraction(
  db: DbClient,
  input: { documentId: string; errorCode: string; errorMessage: string; sourceSha256: string | null }
): Promise<void> {
  const { error } = await db.from("document_extractions").upsert(
    {
      document_id: input.documentId,
      extraction_status: "failed" satisfies ExtractionStatus,
      extraction_method: null,
      extracted_text: null,
      page_count: null,
      ocr_pages: null,
      character_count: 0,
      word_count: 0,
      text_quality_score: null,
      source_sha256: input.sourceSha256,
      error_code: input.errorCode,
      error_message: input.errorMessage.slice(0, 500),
      processed_at: new Date().toISOString(),
    },
    { onConflict: "document_id" }
  );
  if (error) throw new DataError(error.message, error.code);
}
