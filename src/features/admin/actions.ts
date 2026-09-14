"use server";

import { revalidatePath } from "next/cache";

import { listModules, listSubjects } from "@/lib/data/academic";
import { getDocumentById } from "@/lib/data/documents";
import { getDocumentStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import type { Module, Subject } from "@/types";

import {
  ADMIN_MESSAGES,
  type DeleteDocumentResult,
  deleteDocumentForAdmin,
  type LifecycleResult,
  setPublicationStatusForAdmin,
  uploadDocumentForAdmin,
  type UploadResult,
} from "./core";
import { AdminAccessDeniedError, requireAdminActor } from "./guards";
import { ACCEPTED_FILE_TYPES_LABEL } from "./schemas";

/**
 * Admin server actions (Phase 11A / 11A.1). Every action independently requires an
 * admin actor — the admin layout is not the security boundary — then hands
 * an RLS-scoped client plus the server-only storage adapter to the core.
 * Nothing here ever returns provider errors or credentials.
 */

export type { DeleteDocumentResult, LifecycleResult, UploadResult };

const DENIED = "You don't have permission to perform this action.";

function log(event: string, details?: Record<string, unknown>) {
  console.error(`[admin] ${event}`, details ?? {});
}

async function adminContext() {
  const { user } = await requireAdminActor();
  const db = await createClient();
  return { user: { id: user.id }, db, storage: getDocumentStorage(), log };
}

function revalidateAdminViews() {
  revalidatePath("/admin");
  revalidatePath("/admin/documents");
}

export async function uploadDocumentAction(formData: FormData): Promise<UploadResult> {
  let ctx: Awaited<ReturnType<typeof adminContext>>;
  try {
    ctx = await adminContext();
  } catch (e) {
    return { ok: false, message: e instanceof AdminAccessDeniedError ? DENIED : ADMIN_MESSAGES.uploadFailed };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, fieldErrors: { file: `Please choose a ${ACCEPTED_FILE_TYPES_LABEL} file.` } };

  const str = (k: string) => formData.get(k);
  const fields = {
    documentType: str("documentType"),
    resourceAccess: str("resourceAccess"),
    schemeId: str("schemeId"),
    branchId: str("branchId"),
    semesterId: str("semesterId"),
    subjectId: str("subjectId"),
    moduleId: str("moduleId"),
    title: str("title"),
    description: str("description"),
    adminNotes: str("adminNotes"),
    sourceType: str("sourceType"),
    sourceName: str("sourceName"),
    sourceUrl: str("sourceUrl"),
    examSession: str("examSession"),
    examYear: str("examYear"),
    // Unchecked checkboxes are absent from FormData; the form always sends an explicit value.
    analysisEnabled: str("analysisEnabled"),
  };

  const result = await uploadDocumentForAdmin(ctx, fields, {
    name: file.name,
    type: file.type,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (result.ok) revalidateAdminViews();
  return result;
}

/** Publish, archive or restore (archived → draft). */
export async function setPublicationStatusAction(input: {
  documentId: string;
  status: "draft" | "published" | "archived";
}): Promise<LifecycleResult> {
  let ctx: Awaited<ReturnType<typeof adminContext>>;
  try {
    ctx = await adminContext();
  } catch (e) {
    return { ok: false, message: e instanceof AdminAccessDeniedError ? DENIED : ADMIN_MESSAGES.updateFailed };
  }
  const result = await setPublicationStatusForAdmin(ctx, input);
  if (result.ok) {
    revalidateAdminViews();
    revalidatePath("/student-corner");
  }
  return result;
}

/**
 * Permanent delete (Phase 11D). Admin-only; the storage key stays on the
 * server. `storageCleanup: "failed"` is surfaced honestly to the admin.
 */
export async function deleteDocumentAction(input: { documentId: string }): Promise<DeleteDocumentResult> {
  let ctx: Awaited<ReturnType<typeof adminContext>>;
  try {
    ctx = await adminContext();
  } catch (e) {
    return { ok: false, code: "delete_failed", message: e instanceof AdminAccessDeniedError ? DENIED : ADMIN_MESSAGES.deleteFailed };
  }
  const result = await deleteDocumentForAdmin(ctx, input);
  if (result.ok) {
    revalidateAdminViews();
    revalidatePath(`/admin/documents/${result.documentId}`);
    revalidatePath("/student-corner");
    revalidatePath("/admin/important-questions");
  }
  return result;
}

export type DocumentUrlResult = { ok: true; url: string } | { ok: false; message: string };

/** Short-lived link to the raw file (admin only; private bucket, presigned). */
export async function getDocumentUrlAction(input: { documentId: string }): Promise<DocumentUrlResult> {
  try {
    const ctx = await adminContext();
    if (!ctx.storage) return { ok: false, message: ADMIN_MESSAGES.storageUnavailable };
    const doc = await getDocumentById(ctx.db, String(input?.documentId ?? ""));
    if (!doc) return { ok: false, message: ADMIN_MESSAGES.notFound };
    const url = await ctx.storage.getDocumentUrl(doc.storage_key);
    return url ? { ok: true, url } : { ok: false, message: ADMIN_MESSAGES.storageFailed };
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) return { ok: false, message: DENIED };
    log("document.url_failed", { error: String(e) });
    return { ok: false, message: ADMIN_MESSAGES.storageFailed };
  }
}

export type SubjectListResult = { ok: true; items: Subject[] } | { ok: false; message: string };

/** Subjects for the cascade's final step (scheme/branch/semester reuse the Phase 4 actions). */
export async function fetchSubjectsForSemester(input: { semesterId: string }): Promise<SubjectListResult> {
  try {
    await requireAdminActor();
    const db = await createClient();
    return { ok: true, items: await listSubjects(db, { semesterId: String(input?.semesterId ?? "") }) };
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.academicsUnavailable };
  }
}

export type ModuleListResult = { ok: true; items: Module[] } | { ok: false; message: string };

/** Modules of a subject (important-questions module scope). */
export async function fetchModulesForSubjectAdmin(input: { subjectId: string }): Promise<ModuleListResult> {
  try {
    await requireAdminActor();
    const db = await createClient();
    return { ok: true, items: await listModules(db, { subjectId: String(input?.subjectId ?? "") }) };
  } catch {
    return { ok: false, message: ADMIN_MESSAGES.academicsUnavailable };
  }
}
