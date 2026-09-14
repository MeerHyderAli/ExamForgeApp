import { createHash } from "node:crypto";

import type { z } from "zod";

import { getModule, getSubject, listBranches, listSchemes, listSemesters } from "@/lib/data/academic";
import {
  createDocumentSource,
  deleteDocumentSource,
  findDocumentBySha256,
  getDocumentById,
  updatePublicationStatus,
} from "@/lib/data/documents";
import { findActiveGenerationForSubject } from "@/lib/data/important-question-generations";
import { DataError, type DbClient, UNIQUE_VIOLATION } from "@/lib/data/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { DocumentMimeType, DocumentSource, DocumentType, PublicationStatus } from "@/types";

import {
  canTransitionPublication,
  deleteDocumentSchema,
  getMaxUploadBytes,
  IMAGE_MAX_BYTES,
  sanitizeFileName,
  setPublicationStatusSchema,
  type UploadDocumentInput,
  type UploadFieldErrors,
  uploadDocumentSchema,
  validateDocumentFile,
} from "./schemas";

/**
 * Admin document core (Phase 11A / 11A.1) — framework-free so it runs
 * against the real migrations with an injected storage adapter.
 *
 * Callers (server actions) have ALREADY proven the actor is an admin; the
 * database re-checks via RLS (`is_admin()`), so a non-admin client here
 * still cannot read or write anything.
 *
 * Upload ordering (R2 and Postgres cannot share a transaction):
 *   validate → academic scope → sha256 → duplicate probe → upload bytes →
 *   insert metadata → on insert failure: best-effort delete of the object.
 * A failed upload therefore never leaves a metadata row; the worst case is
 * an orphaned object if the cleanup delete also fails (logged).
 *
 * Lifecycle: draft → published → archived → draft (restore, Phase 11D).
 * Hard delete (Phase 11D) removes the row first, then the object.
 */

export const ADMIN_MESSAGES = {
  uploadFailed: "We couldn't upload this document. Please try again.",
  storageUnavailable: "Document storage is not configured. Configure Cloudflare R2 environment variables to enable document uploads.",
  storageFailed: "Document storage is currently unavailable. Please try again later.",
  duplicateFile: "This file has already been uploaded for this academic scope.",
  academicsUnavailable: "Academic data is currently unavailable. Please try again later.",
  invalidSemester: "That semester is not available for the selected scheme and branch.",
  invalidSubject: "The selected subject does not belong to the chosen scheme, branch and semester.",
  invalidModule: "The selected module does not belong to the chosen subject.",
  notFound: "Document not found.",
  invalidTransition: "This status change is not allowed for the document's current state.",
  updateFailed: "We couldn't update this document. Please try again.",
  deleteFailed: "We couldn't delete this document. Please try again.",
  deleteBlockedGenerating: "An important-question generation is currently running for this document's subject. Wait for it to finish, then delete.",
  deletedStorageFailed: "The document was deleted, but its stored file could not be removed. It will be cleaned up separately.",
} as const;

export type UploadResult =
  | { ok: true; document: DocumentSource }
  | { ok: false; message?: string; fieldErrors?: UploadFieldErrors };

export type LifecycleResult = { ok: true; document: DocumentSource } | { ok: false; message: string };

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

export function fileLimits() {
  return { pdfMaxBytes: getMaxUploadBytes(), imageMaxBytes: IMAGE_MAX_BYTES };
}

const EXT: Record<DocumentMimeType, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "image/jpeg": "jpg",
  "image/png": "png",
};
const TYPE_SEGMENT: Record<DocumentType, string> = {
  syllabus: "syllabus",
  pyq: "question-papers",
  important_questions: "important-questions",
};

/**
 * Deterministic object key built from ids only (never the original
 * filename). Phase 11A keys (`documents/{scheme}/{branch}/{semester}/{subject}/
 * syllabus|question-papers/...pdf`) remain valid — keys are stored per row
 * and never recomputed — so existing objects stay addressable.
 *
 * 11A.1 layout:
 *   documents/{scheme}/{branch}/{semester}/{subject|_semester}/{module?}/{segment}/{id}.{ext}
 */
export function buildStorageKey(params: {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjectId: string | null;
  moduleId: string | null;
  documentType: DocumentType;
  documentId: string;
  mimeType: DocumentMimeType;
}): string {
  const parts = ["documents", params.schemeId, params.branchId, params.semesterId, params.subjectId ?? "_semester"];
  if (params.moduleId) parts.push(params.moduleId);
  parts.push(TYPE_SEGMENT[params.documentType], `${params.documentId}.${EXT[params.mimeType]}`);
  return parts.join("/");
}

/**
 * Server-side academic verification (never trusts client ids):
 *   scheme & branch active → semester belongs to the pair → subject (if any)
 *   belongs to the semester → module (if any) belongs to the subject.
 * The database re-checks the same relationships via composite FKs.
 */
async function verifyAcademicScope(db: DbClient, sel: UploadDocumentInput): Promise<UploadFieldErrors | null> {
  const [schemes, branches, semesters, subject, module] = await Promise.all([
    listSchemes(db),
    listBranches(db),
    listSemesters(db, { schemeId: sel.schemeId, branchId: sel.branchId }),
    sel.subjectId ? getSubject(db, sel.subjectId) : Promise.resolve(null),
    sel.moduleId ? getModule(db, sel.moduleId) : Promise.resolve(null),
  ]);
  const errors: UploadFieldErrors = {};
  if (!schemes.some((s) => s.id === sel.schemeId)) errors.schemeId = "That scheme is not available.";
  if (!branches.some((b) => b.id === sel.branchId)) errors.branchId = "That branch is not available.";
  if (!semesters.some((s) => s.id === sel.semesterId)) errors.semesterId = ADMIN_MESSAGES.invalidSemester;
  if (
    sel.subjectId &&
    (!subject || subject.scheme_id !== sel.schemeId || subject.branch_id !== sel.branchId || subject.semester_id !== sel.semesterId)
  )
    errors.subjectId = ADMIN_MESSAGES.invalidSubject;
  if (sel.moduleId && (!module || module.subject_id !== sel.subjectId)) errors.moduleId = ADMIN_MESSAGES.invalidModule;
  return Object.keys(errors).length ? errors : null;
}

export async function uploadDocumentForAdmin(
  ctx: AdminContext,
  rawFields: unknown,
  file: UploadFile
): Promise<UploadResult> {
  const parsed = uploadDocumentSchema.safeParse(rawFields);
  const checked = validateDocumentFile(
    { name: file.name, type: file.type, size: file.bytes.byteLength, head: file.bytes.subarray(0, 8) },
    fileLimits()
  );
  if (!parsed.success || !checked.ok) {
    const fieldErrors = parsed.success ? {} : toFieldErrors(parsed.error);
    if (!checked.ok) fieldErrors.file = checked.error;
    return { ok: false, fieldErrors };
  }
  const input = parsed.data;
  const mimeType = checked.mime;

  if (!ctx.storage) return { ok: false, message: ADMIN_MESSAGES.storageUnavailable };

  // Academic relationships
  let academicErrors: UploadFieldErrors | null;
  try {
    academicErrors = await verifyAcademicScope(ctx.db, input);
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.academicsUnavailable };
  }
  if (academicErrors) return { ok: false, fieldErrors: academicErrors };

  // Duplicate probe (cheap, before touching storage)
  const sha256 = sha256Hex(file.bytes);
  try {
    if (await findDocumentBySha256(ctx.db, { semesterId: input.semesterId, sha256 }))
      return { ok: false, message: ADMIN_MESSAGES.duplicateFile };
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.uploadFailed };
  }

  const documentId = crypto.randomUUID();
  const storageKey = buildStorageKey({ ...input, documentId, mimeType });

  // 1. Upload bytes
  try {
    await ctx.storage.uploadDocument({
      key: storageKey,
      body: file.bytes,
      contentType: mimeType,
      metadata: { "document-id": documentId, "semester-id": input.semesterId, "document-type": input.documentType },
    });
  } catch (e) {
    ctx.log?.("document.upload.storage_failed", { documentId, error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.storageFailed };
  }

  // 2. Insert metadata; 3. clean up the object if that fails
  try {
    const document = await createDocumentSource(ctx.db, {
      id: documentId,
      scheme_id: input.schemeId,
      branch_id: input.branchId,
      semester_id: input.semesterId,
      subject_id: input.subjectId,
      module_id: input.moduleId,
      document_type: input.documentType,
      resource_access: input.resourceAccess,
      title: input.title,
      original_filename: sanitizeFileName(file.name),
      description: input.description,
      admin_notes: input.adminNotes,
      storage_provider: ctx.storage.provider,
      storage_key: storageKey,
      file_size: file.bytes.byteLength,
      mime_type: mimeType,
      sha256,
      exam_session: input.examSession,
      exam_year: input.examYear,
      source_type: input.sourceType,
      source_name: input.sourceName,
      source_url: input.sourceUrl,
      analysis_enabled: input.analysisEnabled,
      // Documents that opted out of analysis are never processed ("skipped");
      // everything else waits for an admin to run the 11B pipeline.
      processing_status: input.analysisEnabled ? "pending" : "skipped",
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
      // Raced with another upload of the same bytes.
      return { ok: false, message: ADMIN_MESSAGES.duplicateFile };
    }
    return { ok: false, message: ADMIN_MESSAGES.uploadFailed };
  }
}

/** draft → published | archived; published → archived; archived → draft (restore). Never deletes anything. */
export async function setPublicationStatusForAdmin(ctx: AdminContext, raw: unknown): Promise<LifecycleResult> {
  const parsed = setPublicationStatusSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: ADMIN_MESSAGES.notFound };
  const { documentId, status } = parsed.data;

  let current: PublicationStatus;
  try {
    const document = await getDocumentById(ctx.db, documentId);
    if (!document) return { ok: false, message: ADMIN_MESSAGES.notFound };
    current = document.publication_status;
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.updateFailed };
  }
  if (!canTransitionPublication(current, status)) return { ok: false, message: ADMIN_MESSAGES.invalidTransition };

  try {
    const updated = await updatePublicationStatus(ctx.db, { id: documentId, from: current, to: status });
    // null: the row moved on concurrently (or RLS hid it) — report as a transition problem, not success.
    return updated ? { ok: true, document: updated } : { ok: false, message: ADMIN_MESSAGES.invalidTransition };
  } catch (e) {
    ctx.log?.("document.publication.update_failed", { documentId, error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.updateFailed };
  }
}

export type DeleteDocumentResult =
  | { ok: true; documentId: string; title: string; storageCleanup: "deleted" | "failed" | "unconfigured" }
  | { ok: false; code: "not_found" | "already_generating" | "delete_failed"; message: string };

/**
 * Permanent deletion (Phase 11D).
 *
 *   validate id → load → refuse while a generation is running for the
 *   subject → DELETE row (DB cascades extraction; questions keep their text
 *   with source_document_id = null; run history untouched) → best-effort
 *   R2 delete.
 *
 * Ordering is deliberate: once the row is gone no admin/student query can
 * see the document and no new signed URL can be minted. If the object
 * delete then fails we do NOT resurrect the row; the key is logged
 * server-side as an orphan and the result says so honestly
 * (`storageCleanup: "failed"`). The storage key never leaves the server.
 */
export async function deleteDocumentForAdmin(ctx: AdminContext, raw: unknown): Promise<DeleteDocumentResult> {
  const parsed = deleteDocumentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound };
  const { documentId } = parsed.data;

  let title: string;
  let subjectId: string | null;
  try {
    const document = await getDocumentById(ctx.db, documentId);
    if (!document) return { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound };
    title = document.title;
    subjectId = document.subject_id;
  } catch {
    return { ok: false, code: "delete_failed", message: ADMIN_MESSAGES.deleteFailed };
  }

  // A running generation may be reading this document's extraction right now.
  if (subjectId) {
    try {
      const active = await findActiveGenerationForSubject(ctx.db, subjectId);
      if (active) return { ok: false, code: "already_generating", message: ADMIN_MESSAGES.deleteBlockedGenerating };
    } catch {
      return { ok: false, code: "delete_failed", message: ADMIN_MESSAGES.deleteFailed };
    }
  }

  let storageKey: string;
  try {
    const removed = await deleteDocumentSource(ctx.db, documentId);
    // null: deleted concurrently or hidden by RLS — nothing changed, report not found.
    if (!removed) return { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound };
    storageKey = removed.storage_key;
  } catch (e) {
    ctx.log?.("document.delete.db_failed", { documentId, error: String(e) });
    return { ok: false, code: "delete_failed", message: ADMIN_MESSAGES.deleteFailed };
  }

  if (!ctx.storage) {
    ctx.log?.("document.delete.storage_unconfigured", { documentId, storageKey });
    return { ok: true, documentId, title, storageCleanup: "unconfigured" };
  }
  try {
    await ctx.storage.deleteDocument(storageKey);
    return { ok: true, documentId, title, storageCleanup: "deleted" };
  } catch (e) {
    ctx.log?.("document.delete.orphaned_object", { documentId, storageKey, error: String(e) });
    return { ok: true, documentId, title, storageCleanup: "failed" };
  }
}
