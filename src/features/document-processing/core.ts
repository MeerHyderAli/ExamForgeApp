import "server-only";

import { z } from "zod";

import { sha256Hex } from "@/features/admin/core";
import {
  claimDocumentForProcessing,
  getExtractionByDocumentId,
  saveCompletedExtraction,
  saveFailedExtraction,
  setDocumentProcessingStatus,
} from "@/lib/data/document-extractions";
import { getDocumentById } from "@/lib/data/documents";
import type { DbClient } from "@/lib/data/types";
import { extractDocument, ExtractionError, type ExtractionErrorCode, type OcrProvider, type ProcessingLimits } from "@/lib/extraction";
import type { DocumentStorage } from "@/lib/storage/types";
import type { DocumentExtraction, DocumentSourceWithScope, ProcessingStatus } from "@/types/document";

/**
 * Document processing core (Phase 11B) — framework-free orchestration:
 * claim → download from private storage → detect → extract → normalise →
 * quality-gate → persist → release. The caller (server action) supplies an
 * admin-verified, RLS-scoped context; nothing here talks to the browser.
 *
 * Idempotent and retry-safe: one extraction row per document (upsert); a
 * failed run records a `failed` extraction and never leaves `processing`
 * behind. Publication status and the original file are never touched.
 */

export interface ProcessingContext {
  user: { id: string };
  db: DbClient;
  storage: DocumentStorage | null;
  ocr: OcrProvider | null;
  limits: ProcessingLimits;
  log?: (event: string, details?: Record<string, unknown>) => void;
  /** Test hook: replaces the extraction step. */
  extract?: typeof extractDocument;
}

export const PROCESSING_MESSAGES = {
  notFound: "Document not found.",
  storageUnavailable: "Document storage is not configured. Configure Cloudflare R2 to enable processing.",
  alreadyProcessing: "This document is already being processed.",
  notAnalysable: "Analysis is disabled for this document, so it is not processed.",
  failed: "Processing failed. Try again.",
  unavailable: "Processing is temporarily unavailable. Please try again.",
} as const;

/** Admin-facing explanation per error code — never provider/internal detail. */
export const PROCESSING_ERROR_LABELS: Record<ExtractionErrorCode, string> = {
  unsupported_file: "The stored file is not a supported type.",
  file_not_found: "The original file could not be found in storage.",
  invalid_document: "The file could not be opened. It may be corrupted.",
  extraction_failed: "Text could not be extracted from the file.",
  ocr_failed: "OCR failed for this document.",
  ocr_unavailable: "This document needs OCR, which is not configured.",
  too_many_pages: "The document has more pages than the processing limit allows.",
  file_too_large: "The file exceeds the configured extraction size limit.",
  too_much_text: "The extracted text exceeds the configured size limit.",
  too_many_questions: "The extracted question count exceeds the configured limit.",
  source_checksum_mismatch: "The source file checksum does not match the stored record.",
  insufficient_text: "Not enough readable text could be extracted.",
  timeout: "Processing took too long and was stopped.",
  already_processing: "This document is already being processed.",
};

/** States an admin may (re)start processing from. */
export const CLAIMABLE: readonly ProcessingStatus[] = ["pending", "failed", "ready"];

export type ProcessResult =
  | { ok: true; status: "ready"; extraction: ExtractionSummary }
  | { ok: false; code: "already_processing" | "not_found" | "storage_unavailable" | "not_analysable" | "unavailable"; message: string }
  | { ok: false; code: "failed"; errorCode: ExtractionErrorCode; message: string };

/** What the UI needs about an extraction — never the raw text by default. */
export interface ExtractionSummary {
  status: DocumentExtraction["extraction_status"];
  method: DocumentExtraction["extraction_method"];
  pageCount: number | null;
  ocrPages: number | null;
  characterCount: number;
  wordCount: number;
  qualityScore: number | null;
  processedAt: string | null;
  errorCode: string | null;
  errorLabel: string | null;
}

export function toExtractionSummary(e: DocumentExtraction): ExtractionSummary {
  return {
    status: e.extraction_status,
    method: e.extraction_method,
    pageCount: e.page_count,
    ocrPages: e.ocr_pages,
    characterCount: e.character_count,
    wordCount: e.word_count,
    qualityScore: e.text_quality_score,
    processedAt: e.processed_at,
    errorCode: e.error_code,
    errorLabel: e.error_code ? (PROCESSING_ERROR_LABELS[e.error_code as ExtractionErrorCode] ?? PROCESSING_MESSAGES.failed) : null,
  };
}

const idSchema = z.string().uuid();

function withTimeout<T>(p: Promise<T>, ms: number, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      controller.abort();
      reject(new ExtractionError("timeout", `Processing exceeded ${ms} ms.`));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

/**
 * Process (or reprocess) one document. Safe to call repeatedly; concurrent
 * calls for the same document return `already_processing` because the
 * claim is a conditional UPDATE in the database.
 */
export async function processDocumentForAdmin(ctx: ProcessingContext, rawId: unknown): Promise<ProcessResult> {
  const parsed = idSchema.safeParse(rawId);
  if (!parsed.success) return { ok: false, code: "not_found", message: PROCESSING_MESSAGES.notFound };
  const documentId = parsed.data;

  let doc: DocumentSourceWithScope | null;
  try {
    doc = await getDocumentById(ctx.db, documentId);
  } catch {
    return { ok: false, code: "unavailable", message: PROCESSING_MESSAGES.unavailable };
  }
  if (!doc) return { ok: false, code: "not_found", message: PROCESSING_MESSAGES.notFound };
  if (!doc.analysis_enabled) return { ok: false, code: "not_analysable", message: PROCESSING_MESSAGES.notAnalysable };
  if (!ctx.storage) return { ok: false, code: "storage_unavailable", message: PROCESSING_MESSAGES.storageUnavailable };

  // 1. Claim (database-level concurrency guard)
  let claimed: boolean;
  try {
    claimed = await claimDocumentForProcessing(ctx.db, documentId, CLAIMABLE);
  } catch {
    return { ok: false, code: "unavailable", message: PROCESSING_MESSAGES.unavailable };
  }
  if (!claimed) return { ok: false, code: "already_processing", message: PROCESSING_MESSAGES.alreadyProcessing };

  const controller = new AbortController();
  let sourceSha: string | null = doc.sha256;
  try {
    // 2. Download from private storage (server-side; the key never leaves here)
    const bytes = await ctx.storage.downloadDocument(doc.storage_key);
    if (!bytes) throw new ExtractionError("file_not_found", "Object missing in storage.");
    sourceSha = sha256Hex(bytes);

    // 3–7. Detect → extract → normalise → validate (bounded by the timeout)
    const run = ctx.extract ?? extractDocument;
    const outcome = await withTimeout(
      run({ bytes, declaredMimeType: doc.mime_type, limits: ctx.limits, ocr: ctx.ocr, signal: controller.signal }),
      ctx.limits.timeoutMs,
      controller
    );

    // 8. Persist result, then release the claim as ready
    const extraction = await saveCompletedExtraction(ctx.db, {
      documentId,
      method: outcome.method,
      text: outcome.text,
      pageCount: outcome.pageCount,
      ocrPages: outcome.ocrPages,
      characterCount: outcome.characterCount,
      wordCount: outcome.wordCount,
      qualityScore: outcome.qualityScore,
      sourceSha256: sourceSha,
    });
    await setDocumentProcessingStatus(ctx.db, documentId, "ready");
    ctx.log?.("document.process.completed", { documentId, method: outcome.method, quality: outcome.qualityScore, characters: outcome.characterCount });
    return { ok: true, status: "ready", extraction: toExtractionSummary(extraction) };
  } catch (e) {
    const err = e instanceof ExtractionError ? e : new ExtractionError("extraction_failed", "Unexpected processing error.", e);
    ctx.log?.("document.process.failed", { documentId, code: err.code, error: String(err.cause ?? err.message) });
    const label = PROCESSING_ERROR_LABELS[err.code];
    // Record the failure; never leave the document stuck in "processing".
    try {
      await saveFailedExtraction(ctx.db, { documentId, errorCode: err.code, errorMessage: err.message, sourceSha256: sourceSha });
    } catch (persistError) {
      ctx.log?.("document.process.persist_failed", { documentId, error: String(persistError) });
    }
    try {
      await setDocumentProcessingStatus(ctx.db, documentId, "failed", label);
    } catch (statusError) {
      ctx.log?.("document.process.status_failed", { documentId, error: String(statusError) });
    }
    return { ok: false, code: "failed", errorCode: err.code, message: label };
  }
}

export type ExtractionDetailResult =
  | { ok: true; document: DocumentSourceWithScope; extraction: ExtractionSummary | null; text: string | null }
  | { ok: false; message: string };

/** Full extraction (including text) for the admin detail/inspection view. */
export async function getDocumentExtractionForAdmin(ctx: Pick<ProcessingContext, "db">, rawId: unknown): Promise<ExtractionDetailResult> {
  const parsed = idSchema.safeParse(rawId);
  if (!parsed.success) return { ok: false, message: PROCESSING_MESSAGES.notFound };
  try {
    const document = await getDocumentById(ctx.db, parsed.data);
    if (!document) return { ok: false, message: PROCESSING_MESSAGES.notFound };
    const extraction = await getExtractionByDocumentId(ctx.db, parsed.data);
    return {
      ok: true,
      document,
      extraction: extraction ? toExtractionSummary(extraction) : null,
      text: extraction?.extraction_status === "completed" ? extraction.extracted_text : null,
    };
  } catch {
    return { ok: false, message: PROCESSING_MESSAGES.unavailable };
  }
}
