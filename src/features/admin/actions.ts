"use server";

import { revalidatePath } from "next/cache";

import { listSubjects } from "@/lib/data/academic";
import { getDocumentById } from "@/lib/data/documents";
import { getDocumentStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import type { Subject } from "@/types";

import {
  ADMIN_MESSAGES,
  deleteDocumentForAdmin,
  type DeleteResult,
  uploadDocumentForAdmin,
  type UploadResult,
} from "./core";
import { AdminAccessDeniedError, requireAdminActor } from "./guards";

/**
 * Admin server actions (Phase 11A). Every action independently requires an
 * admin actor — the admin layout is not the security boundary — then hands
 * an RLS-scoped client plus the server-only storage adapter to the core.
 * Nothing here ever returns provider errors or credentials.
 */

export type { DeleteResult, UploadResult };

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
  if (!(file instanceof File)) return { ok: false, fieldErrors: { file: "Please choose a PDF file." } };

  const fields = {
    schemeId: formData.get("schemeId"),
    branchId: formData.get("branchId"),
    semesterId: formData.get("semesterId"),
    subjectId: formData.get("subjectId"),
    documentType: formData.get("documentType"),
    examMonth: formData.get("examMonth"),
    examYear: formData.get("examYear"),
  };

  const result = await uploadDocumentForAdmin(ctx, fields, {
    name: file.name,
    type: file.type,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (result.ok) revalidateAdminViews();
  return result;
}

export async function deleteDocumentAction(input: { documentId: string }): Promise<DeleteResult> {
  let ctx: Awaited<ReturnType<typeof adminContext>>;
  try {
    ctx = await adminContext();
  } catch (e) {
    return { ok: false, message: e instanceof AdminAccessDeniedError ? DENIED : ADMIN_MESSAGES.deleteFailed };
  }
  const result = await deleteDocumentForAdmin(ctx, input);
  if (result.ok) revalidateAdminViews();
  return result;
}

export type DocumentUrlResult = { ok: true; url: string } | { ok: false; message: string };

/** Short-lived link to the raw PDF (admin only). */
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
