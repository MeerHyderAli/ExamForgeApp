import "server-only";

import { createHash, randomUUID } from "node:crypto";

import {
  createPyqCollection,
  createPyqFile,
  deletePyqCollection,
  deletePyqFileRow,
  findPyqFileByChecksum,
  findPyqFileByOriginalFilename,
  getPyqCollectionById,
  getPyqFileForAdmin,
  listPyqDependents,
  updatePyqCollection,
  updatePyqFile,
} from "@/lib/data/pyqs";
import { DataError, type DbClient, UNIQUE_VIOLATION } from "@/lib/data/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { PublicationStatus, PyqCollection, PyqFile } from "@/types";

import { analyzePdfFiles, analyzeZipArchive, type ImportCandidate, type ImportPreviewItem, toPreviewItem } from "./import";
import {
  collectionIdSchema,
  createPyqCollectionSchema,
  pyqFileIdSchema,
  setPyqCollectionStatusSchema,
  setPyqFileStatusSchema,
  updatePyqCollectionSchema,
  updatePyqFileMetadataSchema,
} from "./schemas";

export const PYQ_ADMIN_MESSAGES = {
  unavailable: "The PYQ library is temporarily unavailable. Please try again.",
  storageUnavailable: "Document storage is not configured, so PYQs cannot be uploaded right now.",
  storageFailed: "We couldn't store this PDF. Please try again.",
  uploadFailed: "We couldn't import these PYQs. Please try again.",
  saveFailed: "We couldn't save this PYQ change. Please try again.",
  notFound: "That PYQ item no longer exists.",
  duplicateCollection: "A PYQ collection already exists for this branch, year and session.",
  duplicateFile: "Duplicate file.",
  badBranch: "The selected branch is not available.",
  noValidFiles: "There are no valid new PDFs to import.",
  invalidTransition: "That publication status change is not allowed.",
  deleteBlocked: "This collection still has PYQ files. Archive it or delete the files first.",
  deleteFailed: "We couldn't delete this PYQ item. Please try again.",
} as const;

export interface PyqAdminContext {
  db: DbClient;
  storage: DocumentStorage | null;
  user: { id: string };
  log?: (event: string, details?: Record<string, unknown>) => void;
}

export interface UploadFile {
  name: string;
  type?: string;
  bytes: Uint8Array;
}

export type PyqFieldErrors = Record<string, string>;
export type PyqResult<T> = { ok: true; item: T } | { ok: false; message?: string; fieldErrors?: PyqFieldErrors };
export type PyqVoid = { ok: true } | { ok: false; message?: string; fieldErrors?: PyqFieldErrors };

export type PyqImportPreviewResult =
  | { ok: true; collectionId: string; items: ImportPreviewItem[]; validCount: number; duplicateCount: number; invalidCount: number }
  | { ok: false; message: string; items?: ImportPreviewItem[] };

export type PyqImportResult =
  | { ok: true; collectionId: string; items: ImportPreviewItem[]; importedCount: number; skippedCount: number }
  | { ok: false; message: string; items?: ImportPreviewItem[] };

export type PyqDeleteResult =
  | { ok: true; storageCleanup?: "deleted" | "failed" | "unconfigured"; name?: string }
  | { ok: false; code: "not_found" | "blocked" | "delete_failed"; message: string };

function toFieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }): PyqFieldErrors {
  return Object.fromEntries(error.issues.map((i) => {
    const first = i.path[0];
    return [typeof first === "symbol" || first == null ? "form" : String(first), i.message];
  }));
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function buildPyqStorageKey(params: { branchId: string; collectionId: string; fileId: string }): string {
  return `pyqs/${params.branchId}/${params.collectionId}/${params.fileId}.pdf`;
}

function inferSubjectCode(filename: string): string | null {
  const stem = filename.replace(/\.pdf$/i, "").trim().toUpperCase();
  const cleaned = stem.replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]{2,10}[0-9][A-Z0-9]{1,12}$/.test(cleaned) ? cleaned.slice(0, 40) : null;
}

async function ensureActiveBranch(db: DbClient, branchId: string): Promise<boolean> {
  const { data, error } = await db.from("branches").select("id,is_active").eq("id", branchId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return Boolean(data?.is_active);
}

function canTransition(from: PublicationStatus, to: PublicationStatus): boolean {
  if (from === to) return true;
  if (from === "draft") return to === "published" || to === "archived";
  if (from === "published") return to === "archived";
  if (from === "archived") return to === "draft" || to === "published";
  return false;
}

function log(ctx: PyqAdminContext, event: string, details?: Record<string, unknown>): void {
  ctx.log?.(`pyq.${event}`, details);
}

export async function createPyqCollectionForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqResult<PyqCollection>> {
  const parsed = createPyqCollectionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    if (!(await ensureActiveBranch(ctx.db, parsed.data.branchId))) return { ok: false, fieldErrors: { branchId: PYQ_ADMIN_MESSAGES.badBranch } };
    const item = await createPyqCollection(ctx.db, {
      branch_id: parsed.data.branchId,
      exam_year: parsed.data.examYear,
      exam_session: parsed.data.examSession,
      title: parsed.data.title,
      description: parsed.data.description,
      created_by: ctx.user.id,
    });
    return { ok: true, item };
  } catch (e) {
    log(ctx, "collection.create_failed", { error: String(e) });
    if (e instanceof DataError && e.code === UNIQUE_VIOLATION) return { ok: false, message: PYQ_ADMIN_MESSAGES.duplicateCollection };
    return fail(PYQ_ADMIN_MESSAGES.saveFailed);
  }
}

export async function updatePyqCollectionForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqResult<PyqCollection>> {
  const parsed = updatePyqCollectionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    const item = await updatePyqCollection(ctx.db, parsed.data.collectionId, { title: parsed.data.title, description: parsed.data.description });
    return item ? { ok: true, item } : fail(PYQ_ADMIN_MESSAGES.notFound);
  } catch (e) {
    log(ctx, "collection.update_failed", { error: String(e) });
    return fail(PYQ_ADMIN_MESSAGES.saveFailed);
  }
}

export async function setPyqCollectionStatusForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqResult<PyqCollection>> {
  const parsed = setPyqCollectionStatusSchema.safeParse(raw);
  if (!parsed.success) return fail(PYQ_ADMIN_MESSAGES.notFound);
  try {
    const current = await getPyqCollectionById(ctx.db, parsed.data.collectionId);
    if (!current) return fail(PYQ_ADMIN_MESSAGES.notFound);
    if (!canTransition(current.publication_status as PublicationStatus, parsed.data.status)) return fail(PYQ_ADMIN_MESSAGES.invalidTransition);
    const item = await updatePyqCollection(ctx.db, parsed.data.collectionId, { publication_status: parsed.data.status });
    return item ? { ok: true, item } : fail(PYQ_ADMIN_MESSAGES.notFound);
  } catch (e) {
    log(ctx, "collection.status_failed", { error: String(e) });
    return fail(PYQ_ADMIN_MESSAGES.saveFailed);
  }
}

async function annotateCandidates(ctx: PyqAdminContext, collectionId: string, candidates: ImportCandidate[]): Promise<{ candidate: ImportCandidate; preview: ImportPreviewItem; checksum?: string }[]> {
  const annotated: { candidate: ImportCandidate; preview: ImportPreviewItem; checksum?: string }[] = [];
  for (const candidate of candidates) {
    if (candidate.status !== "valid") {
      annotated.push({ candidate, preview: toPreviewItem(candidate) });
      continue;
    }
    const checksum = sha256Hex(candidate.bytes);
    const [byChecksum, byName] = await Promise.all([
      findPyqFileByChecksum(ctx.db, { collectionId, checksum }),
      findPyqFileByOriginalFilename(ctx.db, { collectionId, originalFilename: candidate.filename }),
    ]);
    if (byChecksum || byName) {
      annotated.push({
        candidate: { ...candidate, status: "duplicate", error: PYQ_ADMIN_MESSAGES.duplicateFile },
        preview: toPreviewItem({ ...candidate, status: "duplicate", error: PYQ_ADMIN_MESSAGES.duplicateFile }, checksum),
        checksum,
      });
    } else {
      annotated.push({ candidate, preview: toPreviewItem(candidate, checksum), checksum });
    }
  }
  return annotated;
}

async function previewCandidates(ctx: PyqAdminContext, rawCollection: unknown, candidates: ImportCandidate[]): Promise<PyqImportPreviewResult> {
  const parsed = collectionIdSchema.safeParse(rawCollection);
  if (!parsed.success) return { ok: false, message: PYQ_ADMIN_MESSAGES.notFound };
  try {
    const collection = await getPyqCollectionById(ctx.db, parsed.data.collectionId);
    if (!collection) return { ok: false, message: PYQ_ADMIN_MESSAGES.notFound };
    const annotated = await annotateCandidates(ctx, parsed.data.collectionId, candidates);
    const items = annotated.map((a) => a.preview);
    return {
      ok: true,
      collectionId: parsed.data.collectionId,
      items,
      validCount: items.filter((i) => i.status === "valid").length,
      duplicateCount: items.filter((i) => i.status === "duplicate").length,
      invalidCount: items.filter((i) => i.status === "invalid" || i.status === "unsupported").length,
    };
  } catch (e) {
    log(ctx, "import.preview_failed", { error: String(e) });
    return { ok: false, message: PYQ_ADMIN_MESSAGES.uploadFailed };
  }
}

export async function previewZipForAdmin(ctx: PyqAdminContext, rawCollection: unknown, file: UploadFile): Promise<PyqImportPreviewResult> {
  const analysis = await analyzeZipArchive({ name: file.name, bytes: file.bytes });
  if (!analysis.ok) return { ok: false, message: analysis.message ?? PYQ_ADMIN_MESSAGES.uploadFailed };
  return previewCandidates(ctx, rawCollection, analysis.items);
}

export async function previewPdfFilesForAdmin(ctx: PyqAdminContext, rawCollection: unknown, files: UploadFile[]): Promise<PyqImportPreviewResult> {
  return previewCandidates(ctx, rawCollection, analyzePdfFiles(files));
}

async function importCandidates(ctx: PyqAdminContext, rawCollection: unknown, candidates: ImportCandidate[]): Promise<PyqImportResult> {
  const parsed = collectionIdSchema.safeParse(rawCollection);
  if (!parsed.success) return { ok: false, message: PYQ_ADMIN_MESSAGES.notFound };
  if (!ctx.storage) return { ok: false, message: PYQ_ADMIN_MESSAGES.storageUnavailable };
  let collection;
  try {
    collection = await getPyqCollectionById(ctx.db, parsed.data.collectionId);
    if (!collection) return { ok: false, message: PYQ_ADMIN_MESSAGES.notFound };
  } catch {
    return { ok: false, message: PYQ_ADMIN_MESSAGES.unavailable };
  }
  const annotated = await annotateCandidates(ctx, parsed.data.collectionId, candidates);
  const valid = annotated.filter((a) => a.candidate.status === "valid" && a.checksum);
  if (valid.length === 0) return { ok: false, message: PYQ_ADMIN_MESSAGES.noValidFiles, items: annotated.map((a) => a.preview) };

  const previews: ImportPreviewItem[] = [];
  let importedCount = 0;
  for (const entry of annotated) {
    if (entry.candidate.status !== "valid" || !entry.checksum) {
      previews.push(entry.preview);
      continue;
    }
    const fileId = randomUUID();
    const storageKey = buildPyqStorageKey({ branchId: collection.branch_id, collectionId: parsed.data.collectionId, fileId });
    try {
      await ctx.storage.uploadDocument({
        key: storageKey,
        body: entry.candidate.bytes,
        contentType: "application/pdf",
        metadata: { "pyq-file-id": fileId, "pyq-collection-id": parsed.data.collectionId },
      });
    } catch (e) {
      log(ctx, "import.storage_failed", { fileId, error: String(e) });
      previews.push({ ...entry.preview, status: "invalid", error: PYQ_ADMIN_MESSAGES.storageFailed });
      continue;
    }
    try {
      await createPyqFile(ctx.db, {
        id: fileId,
        collection_id: parsed.data.collectionId,
        original_filename: entry.candidate.filename,
        title: null,
        storage_provider: ctx.storage.provider,
        storage_key: storageKey,
        mime_type: "application/pdf",
        file_size: entry.candidate.bytes.byteLength,
        checksum: entry.checksum,
        publication_status: "draft",
        subject_code: inferSubjectCode(entry.candidate.filename),
        uploaded_by: ctx.user.id,
      });
      importedCount += 1;
      previews.push({ ...entry.preview, warnings: [...entry.preview.warnings, "Imported as draft."] });
    } catch (e) {
      log(ctx, "import.metadata_failed", { fileId, error: String(e) });
      try {
        await ctx.storage.deleteDocument(storageKey);
      } catch (cleanupError) {
        log(ctx, "import.cleanup_failed", { fileId, storageKey, error: String(cleanupError) });
      }
      previews.push({
        ...entry.preview,
        status: e instanceof DataError && e.code === UNIQUE_VIOLATION ? "duplicate" : "invalid",
        error: e instanceof DataError && e.code === UNIQUE_VIOLATION ? PYQ_ADMIN_MESSAGES.duplicateFile : PYQ_ADMIN_MESSAGES.uploadFailed,
      });
    }
  }

  return { ok: true, collectionId: parsed.data.collectionId, items: previews, importedCount, skippedCount: previews.length - importedCount };
}

export async function importZipForAdmin(ctx: PyqAdminContext, rawCollection: unknown, file: UploadFile): Promise<PyqImportResult> {
  const analysis = await analyzeZipArchive({ name: file.name, bytes: file.bytes });
  if (!analysis.ok) return { ok: false, message: analysis.message ?? PYQ_ADMIN_MESSAGES.uploadFailed };
  return importCandidates(ctx, rawCollection, analysis.items);
}

export async function importPdfFilesForAdmin(ctx: PyqAdminContext, rawCollection: unknown, files: UploadFile[]): Promise<PyqImportResult> {
  return importCandidates(ctx, rawCollection, analyzePdfFiles(files));
}

export async function updatePyqFileMetadataForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqResult<PyqFile>> {
  const parsed = updatePyqFileMetadataSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    const item = await updatePyqFile(ctx.db, parsed.data.fileId, {
      title: parsed.data.title,
      subject_code: parsed.data.subjectCode,
      source_name: parsed.data.sourceName,
      description: parsed.data.description,
      scheme_id: parsed.data.schemeId,
      semester_id: parsed.data.semesterId,
      subject_id: parsed.data.subjectId,
    });
    return item ? { ok: true, item } : fail(PYQ_ADMIN_MESSAGES.notFound);
  } catch (e) {
    log(ctx, "file.metadata_failed", { error: String(e) });
    return fail(PYQ_ADMIN_MESSAGES.saveFailed);
  }
}

export async function setPyqFileStatusForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqResult<PyqFile>> {
  const parsed = setPyqFileStatusSchema.safeParse(raw);
  if (!parsed.success) return fail(PYQ_ADMIN_MESSAGES.notFound);
  try {
    const current = await getPyqFileForAdmin(ctx.db, parsed.data.fileId);
    if (!current) return fail(PYQ_ADMIN_MESSAGES.notFound);
    if (!canTransition(current.publication_status as PublicationStatus, parsed.data.status)) return fail(PYQ_ADMIN_MESSAGES.invalidTransition);
    const item = await updatePyqFile(ctx.db, parsed.data.fileId, { publication_status: parsed.data.status });
    return item ? { ok: true, item } : fail(PYQ_ADMIN_MESSAGES.notFound);
  } catch (e) {
    log(ctx, "file.status_failed", { error: String(e) });
    return fail(PYQ_ADMIN_MESSAGES.saveFailed);
  }
}

export async function getPyqDependentsForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<{ ok: true; items: { dependent: string; count: number }[] } | { ok: false; message: string }> {
  const parsed = collectionIdSchema.or(pyqFileIdSchema).safeParse(raw);
  if (!parsed.success) return { ok: false, message: PYQ_ADMIN_MESSAGES.notFound };
  const id = "collectionId" in parsed.data ? parsed.data.collectionId : parsed.data.fileId;
  const kind = "collectionId" in parsed.data ? "collection" : "file";
  try {
    return { ok: true, items: await listPyqDependents(ctx.db, { kind, id }) };
  } catch {
    return { ok: false, message: PYQ_ADMIN_MESSAGES.unavailable };
  }
}

export async function deletePyqCollectionForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqDeleteResult> {
  const parsed = collectionIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "not_found", message: PYQ_ADMIN_MESSAGES.notFound };
  try {
    const deps = await listPyqDependents(ctx.db, { kind: "collection", id: parsed.data.collectionId });
    if (deps.some((d) => d.count > 0)) return { ok: false, code: "blocked", message: PYQ_ADMIN_MESSAGES.deleteBlocked };
    await deletePyqCollection(ctx.db, parsed.data.collectionId);
    return { ok: true };
  } catch (e) {
    log(ctx, "collection.delete_failed", { error: String(e) });
    return { ok: false, code: "delete_failed", message: PYQ_ADMIN_MESSAGES.deleteFailed };
  }
}

export async function deletePyqFileForAdmin(ctx: PyqAdminContext, raw: unknown): Promise<PyqDeleteResult> {
  const parsed = pyqFileIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "not_found", message: PYQ_ADMIN_MESSAGES.notFound };
  let removed: { storage_key: string; original_filename: string } | null;
  try {
    removed = await deletePyqFileRow(ctx.db, parsed.data.fileId);
    if (!removed) return { ok: false, code: "not_found", message: PYQ_ADMIN_MESSAGES.notFound };
  } catch (e) {
    log(ctx, "file.delete_db_failed", { error: String(e) });
    return { ok: false, code: "delete_failed", message: PYQ_ADMIN_MESSAGES.deleteFailed };
  }

  if (!ctx.storage) return { ok: true, storageCleanup: "unconfigured", name: removed.original_filename };
  try {
    await ctx.storage.deleteDocument(removed.storage_key);
    return { ok: true, storageCleanup: "deleted", name: removed.original_filename };
  } catch (e) {
    log(ctx, "file.delete_storage_failed", { storageKey: removed.storage_key, error: String(e) });
    return { ok: true, storageCleanup: "failed", name: removed.original_filename };
  }
}
