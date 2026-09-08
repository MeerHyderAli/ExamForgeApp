import { createHash } from "node:crypto";

import type { z } from "zod";

import { getSubject, listBranches, listSchemes, listSemesters } from "@/lib/data/academic";
import {
  createDocumentSource,
  deleteDocumentSource,
  findDocumentByChecksum,
  findQuestionPaperForSession,
  getDocumentById,
} from "@/lib/data/documents";
import { DataError, type DbClient, UNIQUE_VIOLATION } from "@/lib/data/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { DocumentSource, DocumentSourceWithSubject } from "@/types";

import {
  deleteDocumentSchema,
  getMaxUploadBytes,
  PDF_MIME,
  sanitizeFileName,
  type UploadFieldErrors,
  uploadDocumentSchema,
  validatePdfFile,
} from "./schemas";

/**
 * Admin document core (Phase 11A) — framework-free so it runs against the
 * real migrations with an injected storage adapter.
 *
 * Callers (server actions) have ALREADY proven the actor is an admin; the
 * database re-checks via RLS (`is_admin()`), so a non-admin client here
 * still cannot read or write anything.
 *
 * Upload ordering (R2 and Postgres cannot share a transaction):
 *   validate → checksum → duplicate probes → upload bytes → insert metadata
 *   → on insert failure: best-effort delete of the uploaded object.
 * A failed upload therefore never leaves a metadata row; the worst case is
 * an orphaned object if the cleanup delete also fails (logged).
 *
 * Delete ordering: delete object → delete metadata. If the object delete
 * fails the row stays (admin can retry). If the row delete fails after the
 * object is gone, the row is left pointing at nothing — logged and reported
 * as a failure so the admin retries; the second attempt succeeds because a
 * missing object deletes idempotently.
 */

export const ADMIN_MESSAGES = {
  uploadFailed: "We couldn't upload this document. Please try again.",
  storageUnavailable: "Document storage is not configured. Configure Cloudflare R2 environment variables to enable document uploads.",
  storageFailed: "Document storage is currently unavailable. Please try again later.",
  duplicateFile: "This document has already been uploaded.",
  duplicateSession: "A question paper for this subject and exam session already exists. Delete it first to replace it.",
  academicsUnavailable: "Academic data is currently unavailable. Please try again later.",
  invalidAcademics: "The selected subject does not belong to the chosen scheme, branch and semester.",
  deleteFailed: "We couldn't delete this document. Please try again.",
  deleteMetadataFailed: "The file was removed from storage but its record could not be deleted. Please try again.",
  notFound: "Document not found.",
} as const;

export type UploadResult =
  | { ok: true; document: DocumentSource }
  | { ok: false; message?: string; fieldErrors?: UploadFieldErrors };

export type DeleteResult = { ok: true } | { ok: false; message: string };

export interface AdminContext {
  user: { id: string };
  db: DbClient;
  storage: DocumentStorage | null;
  /** Server-side logger for operational details (never shown to users). */
  log?: (event: string, details?: Record<string, unknown>) => void;
}

export interface UploadFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

function toFieldErrors(error: z.ZodError): UploadFieldErrors {
  const out: UploadFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in out)) out[key as keyof UploadFieldErrors] = issue.message;
  }
  return out;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Deterministic object key. Uses ids only (never the original filename) so
 * keys are safe, unique and reconstructible from metadata.
 */
export function buildStorageKey(params: {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjectId: string;
  documentType: "syllabus" | "question_paper";
  documentId: string;
  examYear?: number | null;
  examMonth?: string | null;
}): string {
  const base = `documents/${params.schemeId}/${params.branchId}/${params.semesterId}/${params.subjectId}`;
  return params.documentType === "syllabus"
    ? `${base}/syllabus/${params.documentId}.pdf`
    : `${base}/question-papers/${params.examYear}-${params.examMonth}-${params.documentId}.pdf`;
}

/**
 * The subject must exist (RLS: active) and its stored hierarchy must match
 * the selection; the scheme/branch must be active and the semester must
 * belong to the pair — the same checks onboarding/profile use.
 */
async function verifyAcademicContext(
  db: DbClient,
  sel: { schemeId: string; branchId: string; semesterId: string; subjectId: string }
): Promise<UploadFieldErrors | null> {
  const [schemes, branches, semesters, subject] = await Promise.all([
    listSchemes(db),
    listBranches(db),
    listSemesters(db, { schemeId: sel.schemeId, branchId: sel.branchId }),
    getSubject(db, sel.subjectId),
  ]);
  const errors: UploadFieldErrors = {};
  if (!schemes.some((s) => s.id === sel.schemeId)) errors.schemeId = "That scheme is not available.";
  if (!branches.some((b) => b.id === sel.branchId)) errors.branchId = "That branch is not available.";
  if (!semesters.some((s) => s.id === sel.semesterId)) errors.semesterId = "That semester is not available for the selected scheme and branch.";
  if (
    !subject ||
    subject.scheme_id !== sel.schemeId ||
    subject.branch_id !== sel.branchId ||
    subject.semester_id !== sel.semesterId
  )
    errors.subjectId = ADMIN_MESSAGES.invalidAcademics;
  return Object.keys(errors).length ? errors : null;
}

export async function uploadDocumentForAdmin(
  ctx: AdminContext,
  rawFields: unknown,
  file: UploadFile
): Promise<UploadResult> {
  const parsed = uploadDocumentSchema.safeParse(rawFields);
  const fileError = validatePdfFile(
    { name: file.name, type: file.type, size: file.bytes.byteLength, head: file.bytes.subarray(0, 8) },
    getMaxUploadBytes()
  );
  if (!parsed.success || fileError) {
    const fieldErrors = parsed.success ? {} : toFieldErrors(parsed.error);
    if (fileError) fieldErrors.file = fileError;
    return { ok: false, fieldErrors };
  }
  const input = parsed.data;

  if (!ctx.storage) return { ok: false, message: ADMIN_MESSAGES.storageUnavailable };

  // Academic relationships
  let academicErrors: UploadFieldErrors | null;
  try {
    academicErrors = await verifyAcademicContext(ctx.db, input);
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.academicsUnavailable };
  }
  if (academicErrors) return { ok: false, fieldErrors: academicErrors };

  // Duplicate probes (cheap, before touching storage)
  const checksum = sha256Hex(file.bytes);
  try {
    if (await findDocumentByChecksum(ctx.db, { subjectId: input.subjectId, checksum }))
      return { ok: false, message: ADMIN_MESSAGES.duplicateFile };
    if (
      input.documentType === "question_paper" &&
      (await findQuestionPaperForSession(ctx.db, {
        subjectId: input.subjectId,
        examYear: input.examYear,
        examMonth: input.examMonth,
      }))
    )
      return { ok: false, message: ADMIN_MESSAGES.duplicateSession };
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.uploadFailed };
  }

  const documentId = crypto.randomUUID();
  const storageKey = buildStorageKey({ ...input, documentId });

  // 1. Upload bytes
  try {
    await ctx.storage.uploadDocument({
      key: storageKey,
      body: file.bytes,
      contentType: PDF_MIME,
      metadata: { "document-id": documentId, "subject-id": input.subjectId, "document-type": input.documentType },
    });
  } catch (e) {
    ctx.log?.("document.upload.storage_failed", { documentId, error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.storageFailed };
  }

  // 2. Insert metadata; 3. clean up the object if that fails
  try {
    const document = await createDocumentSource(ctx.db, {
      id: documentId,
      subject_id: input.subjectId,
      document_type: input.documentType,
      file_name: sanitizeFileName(file.name),
      storage_provider: ctx.storage.provider,
      storage_key: storageKey,
      file_size: file.bytes.byteLength,
      mime_type: PDF_MIME,
      checksum,
      exam_month: input.examMonth,
      exam_year: input.examYear,
      uploaded_by: ctx.user.id,
    });
    return { ok: true, document };
  } catch (e) {
    ctx.log?.("document.upload.metadata_failed", { documentId, error: String(e) });
    try {
      await ctx.storage.deleteDocument(storageKey);
    } catch (cleanupError) {
      ctx.log?.("document.upload.cleanup_failed", { documentId, storageKey, error: String(cleanupError) });
    }
    if (e instanceof DataError && e.code === UNIQUE_VIOLATION) {
      // Raced with another upload of the same bytes / session.
      return { ok: false, message: input.documentType === "question_paper" ? ADMIN_MESSAGES.duplicateSession : ADMIN_MESSAGES.duplicateFile };
    }
    return { ok: false, message: ADMIN_MESSAGES.uploadFailed };
  }
}

export async function deleteDocumentForAdmin(ctx: AdminContext, raw: unknown): Promise<DeleteResult> {
  const parsed = deleteDocumentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: ADMIN_MESSAGES.notFound };

  let document: DocumentSourceWithSubject | null;
  try {
    document = await getDocumentById(ctx.db, parsed.data.documentId);
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.deleteFailed };
  }
  if (!document) return { ok: false, message: ADMIN_MESSAGES.notFound };
  if (!ctx.storage) return { ok: false, message: ADMIN_MESSAGES.storageUnavailable };

  // 1. Object first — if this fails the row stays and the admin can retry.
  try {
    await ctx.storage.deleteDocument(document.storage_key);
  } catch (e) {
    ctx.log?.("document.delete.storage_failed", { documentId: document.id, error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.storageFailed };
  }

  // 2. Metadata. Failure here leaves a dangling row (object already gone);
  //    retrying is safe because the object delete is idempotent.
  try {
    const removed = await deleteDocumentSource(ctx.db, document.id);
    if (!removed) {
      ctx.log?.("document.delete.metadata_missing", { documentId: document.id });
      return { ok: false, message: ADMIN_MESSAGES.deleteMetadataFailed };
    }
    return { ok: true };
  } catch (e) {
    ctx.log?.("document.delete.metadata_failed", { documentId: document.id, error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.deleteMetadataFailed };
  }
}
