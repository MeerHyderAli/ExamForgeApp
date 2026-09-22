"use server";

import { revalidatePath } from "next/cache";

import { AdminAccessDeniedError, requireAdminActor } from "@/features/admin/guards";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getDocumentStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

import {
  createPyqCollectionForAdmin,
  deletePyqCollectionForAdmin,
  deletePyqFileForAdmin,
  getPyqDependentsForAdmin,
  importPdfFilesForAdmin,
  importZipForAdmin,
  previewPdfFilesForAdmin,
  previewZipForAdmin,
  PYQ_ADMIN_MESSAGES,
  setPyqCollectionStatusForAdmin,
  setPyqFileStatusForAdmin,
  updatePyqCollectionForAdmin,
  updatePyqFileMetadataForAdmin,
  type PyqDeleteResult,
  type PyqImportPreviewResult,
  type PyqImportResult,
  type PyqResult,
  type PyqVoid,
} from "./admin-core";
import { getMyPyqFileUrl, type StudentPyqUrlResult } from "./core";
import { bulkExtractPyqQuestionsForAdmin, extractPyqQuestionsForAdmin, PYQ_EXTRACTION_MESSAGES, updatePyqQuestionForAdminActionCore, type PyqBulkExtractionResult, type PyqExtractionResult } from "./question-core";

export type { PyqDeleteResult, PyqImportPreviewResult, PyqImportResult, PyqResult } from "./admin-core";

const DENIED = "You don't have permission to perform this action.";

function log(event: string, details?: Record<string, unknown>) {
  console.error(`[pyqs] ${event}`, details ?? {});
}

async function adminContext() {
  const { user } = await requireAdminActor();
  const db = await createClient();
  return { user: { id: user.id }, db, storage: getDocumentStorage(), log };
}

function revalidatePyqs() {
  revalidatePath("/admin/pyqs");
  revalidatePath("/pyqs");
  revalidatePath("/student-corner");
  revalidatePath("/exam-prep");
}

async function withAdmin<T>(run: (ctx: Awaited<ReturnType<typeof adminContext>>) => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run(await adminContext());
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) return { ok: false, message: DENIED } as T;
    log("action_failed", { error: String(e).slice(0, 300) });
    return fallback;
  }
}

function fieldsFromForm(formData: FormData) {
  const str = (key: string) => formData.get(key);
  return {
    branchId: str("branchId"),
    examYear: str("examYear"),
    examSession: str("examSession"),
    title: str("title"),
    description: str("description"),
  };
}

async function uploadFile(file: File): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  return { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function fileList(formData: FormData, key: string): File[] {
  return formData.getAll(key).filter((v): v is File => v instanceof File && v.size > 0);
}

export async function createPyqCollectionAction(formData: FormData): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => createPyqCollectionForAdmin(ctx, fieldsFromForm(formData)), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function updatePyqCollectionAction(input: unknown): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => updatePyqCollectionForAdmin(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function setPyqCollectionStatusAction(input: unknown): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => setPyqCollectionStatusForAdmin(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function previewPyqZipAction(formData: FormData): Promise<PyqImportPreviewResult> {
  const zip = formData.get("zip");
  if (!(zip instanceof File) || zip.size === 0) return { ok: false, message: "Please choose a ZIP file." };
  return withAdmin(async (ctx) => previewZipForAdmin(ctx, formData.get("collectionId"), await uploadFile(zip)), { ok: false, message: PYQ_ADMIN_MESSAGES.uploadFailed });
}

export async function importPyqZipAction(formData: FormData): Promise<PyqImportResult> {
  const zip = formData.get("zip");
  if (!(zip instanceof File) || zip.size === 0) return { ok: false, message: "Please choose a ZIP file." };
  const result = await withAdmin(async (ctx) => importZipForAdmin(ctx, formData.get("collectionId"), await uploadFile(zip)), { ok: false, message: PYQ_ADMIN_MESSAGES.uploadFailed });
  if (result.ok && result.importedCount > 0) revalidatePyqs();
  return result;
}

export async function previewPyqPdfFilesAction(formData: FormData): Promise<PyqImportPreviewResult> {
  const files = fileList(formData, "pdfs");
  if (files.length === 0) return { ok: false, message: "Please choose one or more PDFs." };
  return withAdmin(async (ctx) => previewPdfFilesForAdmin(ctx, formData.get("collectionId"), await Promise.all(files.map(uploadFile))), { ok: false, message: PYQ_ADMIN_MESSAGES.uploadFailed });
}

export async function importPyqPdfFilesAction(formData: FormData): Promise<PyqImportResult> {
  const files = fileList(formData, "pdfs");
  if (files.length === 0) return { ok: false, message: "Please choose one or more PDFs." };
  const result = await withAdmin(async (ctx) => importPdfFilesForAdmin(ctx, formData.get("collectionId"), await Promise.all(files.map(uploadFile))), { ok: false, message: PYQ_ADMIN_MESSAGES.uploadFailed });
  if (result.ok && result.importedCount > 0) revalidatePyqs();
  return result;
}

export async function updatePyqFileMetadataAction(input: unknown): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => updatePyqFileMetadataForAdmin(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function setPyqFileStatusAction(input: unknown): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => setPyqFileStatusForAdmin(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function fetchPyqDependentsAction(input: unknown): Promise<{ ok: true; items: { dependent: string; count: number }[] } | { ok: false; message: string }> {
  return withAdmin((ctx) => getPyqDependentsForAdmin(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.unavailable });
}

export async function deletePyqCollectionAction(input: unknown): Promise<PyqDeleteResult> {
  const result = await withAdmin((ctx) => deletePyqCollectionForAdmin(ctx, input), { ok: false, code: "delete_failed", message: PYQ_ADMIN_MESSAGES.deleteFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function deletePyqFileAction(input: unknown): Promise<PyqDeleteResult> {
  const result = await withAdmin((ctx) => deletePyqFileForAdmin(ctx, input), { ok: false, code: "delete_failed", message: PYQ_ADMIN_MESSAGES.deleteFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function extractPyqQuestionsAction(input: { fileId: string }): Promise<PyqExtractionResult> {
  const result = await withAdmin((ctx) => extractPyqQuestionsForAdmin(ctx, input?.fileId, { forceReplace: true }), { ok: false, code: "unavailable", message: PYQ_EXTRACTION_MESSAGES.unavailable });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function bulkExtractPyqQuestionsAction(input: { fileIds: string[] }): Promise<PyqBulkExtractionResult> {
  const result = await withAdmin((ctx) => bulkExtractPyqQuestionsForAdmin(ctx, input), { ok: false, message: PYQ_EXTRACTION_MESSAGES.unavailable });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function updatePyqQuestionAction(input: unknown): Promise<PyqResult<unknown>> {
  const result = await withAdmin((ctx) => updatePyqQuestionForAdminActionCore(ctx, input), { ok: false, message: PYQ_ADMIN_MESSAGES.saveFailed });
  if (result.ok) revalidatePyqs();
  return result;
}

export async function noopPyqAction(): Promise<PyqVoid> {
  return { ok: true };
}

export async function getMyPyqFileUrlAction(input: { fileId: string; disposition?: "inline" | "download" }): Promise<StudentPyqUrlResult> {
  await requireOnboardedUser();
  const db = await createClient();
  return getMyPyqFileUrl({ db, storage: getDocumentStorage() }, input?.fileId, { disposition: input?.disposition === "download" ? "download" : "inline" });
}
