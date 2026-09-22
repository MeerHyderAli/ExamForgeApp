import type { DocumentMimeType, ExtractionMethod } from "@/types/document";

/**
 * Extraction primitives (Phase 11B). Framework-free; no React, no
 * Supabase. The processing core in `features/document-processing`
 * orchestrates these against storage + database.
 */

export type ExtractionErrorCode =
  | "unsupported_file"
  | "file_not_found"
  | "file_too_large"
  | "invalid_document"
  | "extraction_failed"
  | "ocr_failed"
  | "ocr_unavailable"
  | "too_many_pages"
  | "too_much_text"
  | "too_many_questions"
  | "source_checksum_mismatch"
  | "insufficient_text"
  | "timeout"
  | "already_processing";

export class ExtractionError extends Error {
  constructor(
    readonly code: ExtractionErrorCode,
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export interface ExtractedText {
  /** Raw text, page-separated with form feeds (\f) where the format has pages. */
  text: string;
  pageCount: number | null;
}

export interface OcrInput {
  mimeType: DocumentMimeType;
  bytes: Uint8Array;
  /** For PDFs: page count already known (lets the provider enforce budgets). */
  pageCount: number | null;
  maxPages: number;
  signal?: AbortSignal;
}

export interface OcrResult {
  text: string;
  pagesProcessed: number;
}

/**
 * Pluggable OCR. `null` from the factory = no OCR configured (images and
 * scanned PDFs then fail with `ocr_unavailable`, which the admin sees as a
 * clear message rather than a silent empty extraction).
 */
export interface OcrProvider {
  readonly name: string;
  extractText(input: OcrInput): Promise<OcrResult>;
}

export interface ExtractionOutcome {
  method: ExtractionMethod;
  text: string;
  pageCount: number | null;
  ocrPages: number | null;
  /** 0–100 usability score of the normalised text. */
  qualityScore: number;
  characterCount: number;
  wordCount: number;
}
