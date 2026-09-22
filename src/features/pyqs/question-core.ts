import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

import {
  finishPyqExtractionJob,
  getPyqExtractionJobForAdmin,
  getPyqFileForAdmin,
  replacePyqQuestionsForAdmin,
  updatePyqQuestionForAdmin,
  upsertPyqExtractionJobProcessing,
} from "@/lib/data/pyqs";
import { DataError, type DbClient } from "@/lib/data/types";
import { extractPdfText } from "@/lib/extraction/pdf";
import { ExtractionError } from "@/lib/extraction/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { PyqQuestion } from "@/types";

import {
  normalizeQuestionTextForHash,
  parsePyqQuestionsFromText,
  PYQ_QUESTION_EXTRACTOR_VERSION,
  type ParsedPyqQuestions,
} from "./question-extraction";

export const PYQ_EXTRACTION_MESSAGES = {
  notFound: "That PYQ file was not found.",
  storageUnavailable: "Document storage is not configured. Configure private storage before extracting questions.",
  fileMissing: "The source PDF could not be found in storage.",
  failed: "Question extraction failed. Review the source PDF manually.",
  saved: "Question saved.",
  unavailable: "PYQ question extraction is temporarily unavailable.",
} as const;

export interface PyqQuestionExtractionContext {
  db: DbClient;
  storage: DocumentStorage | null;
  log?: (event: string, details?: Record<string, unknown>) => void;
  /** Test hook: supplies deterministic text without reading a PDF. */
  extractText?: (bytes: Uint8Array) => Promise<{ text: string; pageCount: number | null }>;
}

export type PyqExtractionResult =
  | { ok: true; status: "COMPLETED" | "NEEDS_REVIEW"; questionCount: number; message: string }
  | { ok: false; message: string; code: "not_found" | "storage_unavailable" | "file_missing" | "failed" | "unavailable" };

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function errorLabel(code: string): string {
  switch (code) {
    case "no_question_boundaries": return "No deterministic question boundaries were found.";
    case "ambiguous_duplicate_labels": return "Duplicate question labels were detected.";
    case "invalid_document": return "The PDF could not be opened.";
    case "too_many_pages": return "The PDF has too many pages for extraction.";
    case "extraction_failed": return "PDF text extraction failed.";
    default: return PYQ_EXTRACTION_MESSAGES.failed;
  }
}

async function parsePdf(ctx: PyqQuestionExtractionContext, bytes: Uint8Array): Promise<ParsedPyqQuestions> {
  const extracted = ctx.extractText ? await ctx.extractText(bytes) : await extractPdfText(bytes, { maxPages: 80 });
  if (!extracted.text.trim()) {
    return {
      status: "NEEDS_REVIEW",
      questions: [],
      errorCode: "empty_text",
      errorMessage: "The PDF did not contain extractable text. Use the original paper for review.",
    };
  }
  return parsePyqQuestionsFromText(extracted.text);
}

export async function extractPyqQuestionsForAdmin(ctx: PyqQuestionExtractionContext, rawFileId: unknown): Promise<PyqExtractionResult> {
  const parsedId = z.string().uuid().safeParse(rawFileId);
  if (!parsedId.success) return { ok: false, code: "not_found", message: PYQ_EXTRACTION_MESSAGES.notFound };
  const fileId = parsedId.data;
  try {
    const file = await getPyqFileForAdmin(ctx.db, fileId);
    if (!file) return { ok: false, code: "not_found", message: PYQ_EXTRACTION_MESSAGES.notFound };
    if (!ctx.storage) return { ok: false, code: "storage_unavailable", message: PYQ_EXTRACTION_MESSAGES.storageUnavailable };
    const existing = await getPyqExtractionJobForAdmin(ctx.db, fileId);
    const bytes = await ctx.storage.downloadDocument(file.storage_key);
    if (!bytes) return { ok: false, code: "file_missing", message: PYQ_EXTRACTION_MESSAGES.fileMissing };
    const sourceChecksum = sha256Hex(bytes);
    const job = await upsertPyqExtractionJobProcessing(ctx.db, {
      fileId,
      attemptCount: (existing?.attempt_count ?? 0) + 1,
      extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION,
      sourceChecksum,
    });

    let parsed: ParsedPyqQuestions;
    try {
      parsed = await parsePdf(ctx, bytes);
    } catch (e) {
      const code = e instanceof ExtractionError ? e.code : "extraction_failed";
      await replacePyqQuestionsForAdmin(ctx.db, { fileId, jobId: job.id, questions: [] });
      await finishPyqExtractionJob(ctx.db, job.id, { status: "FAILED", error_code: code, error_message: errorLabel(code), source_checksum: sourceChecksum });
      return { ok: false, code: "failed", message: errorLabel(code) };
    }

    const rows = parsed.questions.map((q) => ({
      pyq_file_id: fileId,
      extraction_job_id: job.id,
      question_number: q.questionNumber,
      section: q.section,
      question_label: q.questionLabel,
      question_text: q.questionText,
      marks: q.marks,
      page_start: q.pageStart,
      page_end: q.pageEnd,
      extraction_state: q.extractionState,
      extraction_confidence: q.extractionConfidence,
      source_text_hash: q.sourceTextHash,
    }));
    await replacePyqQuestionsForAdmin(ctx.db, { fileId, jobId: job.id, questions: rows });
    await finishPyqExtractionJob(ctx.db, job.id, {
      status: parsed.status,
      error_code: parsed.errorCode,
      error_message: parsed.errorMessage,
      source_checksum: sourceChecksum,
    });
    return {
      ok: true,
      status: parsed.status,
      questionCount: rows.length,
      message: parsed.status === "COMPLETED" ? `Extracted ${rows.length} questions.` : `Extraction needs review (${rows.length} candidate questions).`,
    };
  } catch (e) {
    ctx.log?.("pyq.question_extraction.failed", { fileId, error: String(e).slice(0, 300) });
    if (e instanceof DataError) return { ok: false, code: "unavailable", message: PYQ_EXTRACTION_MESSAGES.unavailable };
    return { ok: false, code: "failed", message: PYQ_EXTRACTION_MESSAGES.failed };
  }
}

export const updatePyqQuestionSchema = z.object({
  questionId: z.string().uuid(),
  questionNumber: z.preprocess((v) => v === "" || v == null ? null : Number(v), z.number().int().min(1).max(999).nullable()),
  section: z.preprocess((v) => typeof v === "string" && v.trim() ? v.trim() : null, z.string().max(120).nullable()),
  questionLabel: z.string().trim().min(1).max(80),
  questionText: z.string().trim().min(12).max(12000),
  marks: z.preprocess((v) => v === "" || v == null ? null : Number(v), z.number().int().min(1).max(100).nullable()),
  pageStart: z.preprocess((v) => v === "" || v == null ? null : Number(v), z.number().int().min(1).max(999).nullable()),
  pageEnd: z.preprocess((v) => v === "" || v == null ? null : Number(v), z.number().int().min(1).max(999).nullable()),
  extractionState: z.enum(["EXTRACTED", "NEEDS_REVIEW", "VERIFIED"]),
}).superRefine((value, ctx) => {
  if (value.pageStart && value.pageEnd && value.pageEnd < value.pageStart) {
    ctx.addIssue({ code: "custom", path: ["pageEnd"], message: "End page must be after start page." });
  }
});

export async function updatePyqQuestionForAdminActionCore(ctx: Pick<PyqQuestionExtractionContext, "db" | "log">, raw: unknown): Promise<{ ok: true; item: PyqQuestion } | { ok: false; message: string }> {
  const parsed = updatePyqQuestionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Check the question fields and try again." };
  try {
    const item = await updatePyqQuestionForAdmin(ctx.db, parsed.data.questionId, {
      question_number: parsed.data.questionNumber,
      section: parsed.data.section,
      question_label: parsed.data.questionLabel,
      question_text: parsed.data.questionText,
      marks: parsed.data.marks,
      page_start: parsed.data.pageStart,
      page_end: parsed.data.pageEnd,
      extraction_state: parsed.data.extractionState,
      source_text_hash: createHash("sha256").update(normalizeQuestionTextForHash(parsed.data.questionText)).digest("hex"),
    });
    return item ? { ok: true, item } : { ok: false, message: PYQ_EXTRACTION_MESSAGES.notFound };
  } catch (e) {
    ctx.log?.("pyq.question_update.failed", { error: String(e).slice(0, 300) });
    return { ok: false, message: PYQ_EXTRACTION_MESSAGES.unavailable };
  }
}
