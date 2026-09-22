import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

import {
  claimPyqExtractionJobForAdmin,
  completePyqExtractionJobForAdmin,
  getPyqCollectionById,
  getPyqFileForAdmin,
  updatePyqQuestionForAdmin,
} from "@/lib/data/pyqs";
import { DataError, type DbClient } from "@/lib/data/types";
import { extractPdfText } from "@/lib/extraction/pdf";
import { ExtractionError } from "@/lib/extraction/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { PyqQuestion } from "@/types";

import { PYQ_EXTRACTION_LIMITS, PYQ_QUESTION_EXTRACTOR_VERSION } from "./extraction-constants";
import {
  normalizeQuestionTextForHash,
  parsePyqQuestionsFromText,
  type ParsedPyqQuestions,
} from "./question-extraction";

export const PYQ_EXTRACTION_MESSAGES = {
  notFound: "That PYQ file was not found.",
  storageUnavailable: "Document storage is not configured. Configure private storage before extracting questions.",
  fileMissing: "The source PDF could not be found in storage.",
  failed: "Question extraction failed. Review the source PDF manually.",
  alreadyProcessing: "Extraction is already running for this paper. Refresh the page before retrying.",
  alreadyCurrent: "Extraction is already current for this source PDF and extractor version.",
  archived: "Archived PYQ files or collections cannot be extracted. Restore them before retrying.",
  sourceMismatch: "Source PDF checksum does not match the stored file record. Re-upload the paper before extracting.",
  conflict: "This question changed after the form loaded. Refresh and try again.",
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
  | { ok: true; status: "COMPLETED" | "NEEDS_REVIEW" | "ALREADY_CURRENT"; questionCount: number; message: string }
  | { ok: false; message: string; code: "not_found" | "storage_unavailable" | "file_missing" | "archived" | "already_processing" | "source_mismatch" | "limit_exceeded" | "failed" | "unavailable" };

export type PyqBulkExtractionResult =
  | { ok: true; selectedCount: number; processedCount: number; alreadyCurrentCount: number; failedCount: number; skippedCount: number; items: { fileId: string; ok: boolean; status: string; message: string }[]; message: string }
  | { ok: false; message: string };

const bulkIdsSchema = z.object({ fileIds: z.array(z.string().uuid()).max(PYQ_EXTRACTION_LIMITS.bulkBatchMaxFiles) });

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function errorLabel(code: string): string {
  switch (code) {
    case "no_question_boundaries": return "No deterministic question boundaries were found.";
    case "ambiguous_duplicate_labels": return "Duplicate question labels were detected.";
    case "invalid_document": return "The PDF could not be opened.";
    case "too_many_pages": return "The PDF has too many pages for extraction.";
    case "file_too_large": return "PDF exceeds extraction size limit.";
    case "too_much_text": return "PDF extracted text exceeds extraction size limit.";
    case "too_many_questions": return "PDF contains more detected questions than the extraction limit.";
    case "source_checksum_mismatch": return PYQ_EXTRACTION_MESSAGES.sourceMismatch;
    case "extraction_failed": return "PDF text extraction failed.";
    default: return PYQ_EXTRACTION_MESSAGES.failed;
  }
}

async function parsePdf(ctx: PyqQuestionExtractionContext, bytes: Uint8Array): Promise<ParsedPyqQuestions> {
  if (bytes.byteLength > PYQ_EXTRACTION_LIMITS.maxPdfBytes) {
    throw new ExtractionError("file_too_large", "PDF exceeds extraction size limit.");
  }
  const extracted = ctx.extractText ? await ctx.extractText(bytes) : await extractPdfText(bytes, { maxPages: PYQ_EXTRACTION_LIMITS.maxPages });
  if (extracted.text.length > PYQ_EXTRACTION_LIMITS.maxExtractedTextCharacters) {
    throw new ExtractionError("too_much_text", "PDF extracted text exceeds extraction size limit.");
  }
  if (!extracted.text.trim()) {
    return {
      status: "NEEDS_REVIEW",
      questions: [],
      errorCode: "empty_text",
      errorMessage: "The PDF did not contain extractable text. Use the original paper for review.",
    };
  }
  const parsed = parsePyqQuestionsFromText(extracted.text);
  if (parsed.questions.length > PYQ_EXTRACTION_LIMITS.maxQuestions) {
    throw new ExtractionError("too_many_questions", "PDF contains more detected questions than the extraction limit.");
  }
  return parsed;
}

async function getEligiblePyqFile(ctx: PyqQuestionExtractionContext, fileId: string) {
  const file = await getPyqFileForAdmin(ctx.db, fileId);
  if (!file) return { ok: false as const, result: { ok: false as const, code: "not_found" as const, message: PYQ_EXTRACTION_MESSAGES.notFound } };
  const collection = await getPyqCollectionById(ctx.db, file.collection_id);
  if (!collection) return { ok: false as const, result: { ok: false as const, code: "not_found" as const, message: PYQ_EXTRACTION_MESSAGES.notFound } };
  if (file.publication_status === "archived" || collection.publication_status === "archived") {
    return { ok: false as const, result: { ok: false as const, code: "archived" as const, message: PYQ_EXTRACTION_MESSAGES.archived } };
  }
  return { ok: true as const, file, collection };
}

function toQuestionRows(fileId: string, jobId: string, parsed: ParsedPyqQuestions) {
  return parsed.questions.map((q) => ({
    pyq_file_id: fileId,
    extraction_job_id: jobId,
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
}

export async function extractPyqQuestionsForAdmin(ctx: PyqQuestionExtractionContext, rawFileId: unknown, options: { forceReplace?: boolean } = { forceReplace: true }): Promise<PyqExtractionResult> {
  const parsedId = z.string().uuid().safeParse(rawFileId);
  if (!parsedId.success) return { ok: false, code: "not_found", message: PYQ_EXTRACTION_MESSAGES.notFound };
  const fileId = parsedId.data;
  const started = Date.now();
  try {
    const eligible = await getEligiblePyqFile(ctx, fileId);
    if (!eligible.ok) return eligible.result;
    const file = eligible.file;
    if (!ctx.storage) return { ok: false, code: "storage_unavailable", message: PYQ_EXTRACTION_MESSAGES.storageUnavailable };

    const bytes = await ctx.storage.downloadDocument(file.storage_key);
    if (!bytes) return { ok: false, code: "file_missing", message: PYQ_EXTRACTION_MESSAGES.fileMissing };
    const sourceChecksum = sha256Hex(bytes);
    if (sourceChecksum !== file.checksum) {
      ctx.log?.("pyq.question_extraction.source_mismatch", { fileId, extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION, status: "source_mismatch" });
      return { ok: false, code: "source_mismatch", message: PYQ_EXTRACTION_MESSAGES.sourceMismatch };
    }

    const job = await claimPyqExtractionJobForAdmin(ctx.db, {
      fileId,
      extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION,
      sourceChecksum,
      forceReplace: options.forceReplace ?? true,
    });
    if (!job) return { ok: false, code: "not_found", message: PYQ_EXTRACTION_MESSAGES.notFound };
    if (job.claim_result === "already_processing") {
      return { ok: false, code: "already_processing", message: PYQ_EXTRACTION_MESSAGES.alreadyProcessing };
    }
    if (job.claim_result === "already_current") {
      return { ok: true, status: "ALREADY_CURRENT", questionCount: 0, message: PYQ_EXTRACTION_MESSAGES.alreadyCurrent };
    }

    let parsed: ParsedPyqQuestions;
    try {
      parsed = await parsePdf(ctx, bytes);
    } catch (e) {
      const code = e instanceof ExtractionError ? e.code : "extraction_failed";
      await completePyqExtractionJobForAdmin(ctx.db, {
        jobId: job.id,
        status: "FAILED",
        errorCode: code,
        errorMessage: errorLabel(code),
        sourceChecksum,
        questions: [],
      });
      ctx.log?.("pyq.question_extraction.completed", {
        fileId,
        jobId: job.id,
        extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION,
        status: "FAILED",
        errorCode: code,
        durationMs: Date.now() - started,
        questionCount: 0,
      });
      return { ok: false, code: code === "file_too_large" || code === "too_much_text" || code === "too_many_pages" || code === "too_many_questions" ? "limit_exceeded" : "failed", message: errorLabel(code) };
    }

    const rows = toQuestionRows(fileId, job.id, parsed);
    await completePyqExtractionJobForAdmin(ctx.db, {
      jobId: job.id,
      status: parsed.status,
      errorCode: parsed.errorCode,
      errorMessage: parsed.errorMessage,
      sourceChecksum,
      questions: rows,
    });
    ctx.log?.("pyq.question_extraction.completed", {
      fileId,
      jobId: job.id,
      extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION,
      status: parsed.status,
      durationMs: Date.now() - started,
      questionCount: rows.length,
    });
    return {
      ok: true,
      status: parsed.status,
      questionCount: rows.length,
      message: parsed.status === "COMPLETED" ? `Extracted ${rows.length} questions.` : `Extraction needs review (${rows.length} candidate questions).`,
    };
  } catch (e) {
    ctx.log?.("pyq.question_extraction.failed", { fileId, extractorVersion: PYQ_QUESTION_EXTRACTOR_VERSION, error: String(e).slice(0, 300) });
    if (e instanceof DataError) return { ok: false, code: "unavailable", message: PYQ_EXTRACTION_MESSAGES.unavailable };
    return { ok: false, code: "failed", message: PYQ_EXTRACTION_MESSAGES.failed };
  }
}

export async function bulkExtractPyqQuestionsForAdmin(ctx: PyqQuestionExtractionContext, raw: unknown): Promise<PyqBulkExtractionResult> {
  const parsed = bulkIdsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: `Select up to ${PYQ_EXTRACTION_LIMITS.bulkBatchMaxFiles} valid PYQ files.` };
  const ids = [...new Set(parsed.data.fileIds)].slice(0, PYQ_EXTRACTION_LIMITS.bulkBatchMaxFiles);
  const items: { fileId: string; ok: boolean; status: string; message: string }[] = [];
  for (const fileId of ids) {
    const result = await extractPyqQuestionsForAdmin(ctx, fileId, { forceReplace: false });
    items.push({ fileId, ok: result.ok, status: result.ok ? result.status : result.code, message: result.message });
  }
  const processedCount = items.filter((item) => item.ok && item.status !== "ALREADY_CURRENT").length;
  const alreadyCurrentCount = items.filter((item) => item.ok && item.status === "ALREADY_CURRENT").length;
  const failedCount = items.filter((item) => !item.ok).length;
  return {
    ok: true,
    selectedCount: ids.length,
    processedCount,
    alreadyCurrentCount,
    failedCount,
    skippedCount: 0,
    items,
    message: `${ids.length} selected · ${processedCount} processed · ${alreadyCurrentCount} already current · ${failedCount} failed`,
  };
}

export const updatePyqQuestionSchema = z.object({
  questionId: z.string().uuid(),
  expectedUpdatedAt: z.string().min(1),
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
    const item = await updatePyqQuestionForAdmin(ctx.db, parsed.data.questionId, parsed.data.expectedUpdatedAt, {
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
    return item ? { ok: true, item } : { ok: false, message: PYQ_EXTRACTION_MESSAGES.conflict };
  } catch (e) {
    ctx.log?.("pyq.question_update.failed", { error: String(e).slice(0, 300) });
    return { ok: false, message: PYQ_EXTRACTION_MESSAGES.unavailable };
  }
}
