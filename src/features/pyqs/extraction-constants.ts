export const PYQ_QUESTION_EXTRACTOR_VERSION = "pyq-deterministic-v1";

export const PYQ_EXTRACTION_LIMITS = {
  /** Mirrors the existing 20 MB individual PDF upload limit. */
  maxPdfBytes: 20 * 1024 * 1024,
  /** Native PDF text extraction is bounded; no OCR/provider fallback is used. */
  maxPages: 80,
  /** Prevent unexpectedly huge text payloads from being held/parsed in memory. */
  maxExtractedTextCharacters: 500_000,
  /** Conservative cap for one question paper. */
  maxQuestions: 250,
  /** Manual bulk extraction remains a bounded server action, not a background queue. */
  bulkBatchMaxFiles: 10,
} as const;

export const PYQ_EXTRACTION_LIMIT_LABELS = {
  maxPdfBytes: "20 MB PDF",
  maxPages: "80 pages",
  maxExtractedTextCharacters: "500,000 extracted characters",
  maxQuestions: "250 questions",
  bulkBatchMaxFiles: "10 files per bulk request",
} as const;
