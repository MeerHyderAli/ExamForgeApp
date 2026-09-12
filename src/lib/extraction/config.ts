import { z } from "zod";

/**
 * Centralised processing limits (Phase 11B) — the ONLY place the
 * `DOCUMENT_*` processing variables are read. Same philosophy as
 * `lib/ai/config.ts` and `lib/storage/config.ts`: validated once, defaults
 * documented in docs/SETUP.md, nothing here is `NEXT_PUBLIC_`.
 */
const envSchema = z.object({
  /** Hard cap on pages a PDF may have before we refuse to process it. */
  DOCUMENT_MAX_PAGES: z.coerce.number().int().min(1).max(2000).default(300),
  /** Pages that may go through OCR (each OCR page is expensive). */
  DOCUMENT_MAX_OCR_PAGES: z.coerce.number().int().min(0).max(200).default(20),
  /** Whole-pipeline budget for one document. */
  DOCUMENT_PROCESSING_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(600_000).default(90_000),
  /** Extracted text above this size is rejected (never silently truncated). */
  DOCUMENT_MAX_EXTRACTED_CHARACTERS: z.coerce.number().int().min(10_000).max(10_000_000).default(1_500_000),
  /** Native text at/above this score is accepted without OCR; also the AI-readiness floor. */
  DOCUMENT_MIN_TEXT_QUALITY_SCORE: z.coerce.number().int().min(0).max(100).default(60),
  /** Fewest characters native extraction must yield before quality is even considered. */
  DOCUMENT_MIN_TEXT_CHARACTERS: z.coerce.number().int().min(1).max(100_000).default(200),
});

export type ProcessingEnvSource = Partial<Record<keyof z.infer<typeof envSchema>, string | undefined>>;

export interface ProcessingLimits {
  maxPages: number;
  maxOcrPages: number;
  timeoutMs: number;
  maxCharacters: number;
  minQualityScore: number;
  minCharacters: number;
}

export function parseProcessingLimits(source: ProcessingEnvSource): ProcessingLimits {
  const e = envSchema.parse(source);
  return {
    maxPages: e.DOCUMENT_MAX_PAGES,
    maxOcrPages: e.DOCUMENT_MAX_OCR_PAGES,
    timeoutMs: e.DOCUMENT_PROCESSING_TIMEOUT_MS,
    maxCharacters: e.DOCUMENT_MAX_EXTRACTED_CHARACTERS,
    minQualityScore: e.DOCUMENT_MIN_TEXT_QUALITY_SCORE,
    minCharacters: e.DOCUMENT_MIN_TEXT_CHARACTERS,
  };
}

let cached: ProcessingLimits | null = null;

/** Limits from `process.env` (memoised). Invalid values throw at first use with a clear zod message. */
export function getProcessingLimits(): ProcessingLimits {
  return (cached ??= parseProcessingLimits({
    DOCUMENT_MAX_PAGES: process.env.DOCUMENT_MAX_PAGES,
    DOCUMENT_MAX_OCR_PAGES: process.env.DOCUMENT_MAX_OCR_PAGES,
    DOCUMENT_PROCESSING_TIMEOUT_MS: process.env.DOCUMENT_PROCESSING_TIMEOUT_MS,
    DOCUMENT_MAX_EXTRACTED_CHARACTERS: process.env.DOCUMENT_MAX_EXTRACTED_CHARACTERS,
    DOCUMENT_MIN_TEXT_QUALITY_SCORE: process.env.DOCUMENT_MIN_TEXT_QUALITY_SCORE,
    DOCUMENT_MIN_TEXT_CHARACTERS: process.env.DOCUMENT_MIN_TEXT_CHARACTERS,
  }));
}
