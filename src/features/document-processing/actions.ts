"use server";

import { revalidatePath } from "next/cache";

import { AdminAccessDeniedError, requireAdminActor } from "@/features/admin/guards";
import { getOcrProvider, getProcessingLimits } from "@/lib/extraction";
import { getDocumentStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

import { processDocumentForAdmin, PROCESSING_MESSAGES, type ProcessingContext, type ProcessResult } from "./core";

export type { ProcessResult, ExtractionSummary } from "./core";

const DENIED = "You don't have permission to perform this action.";

function log(event: string, details?: Record<string, unknown>) {
  console.error(`[document-processing] ${event}`, details ?? {});
}

async function processingContext(): Promise<ProcessingContext> {
  const { user } = await requireAdminActor();
  const db = await createClient();
  return { user: { id: user.id }, db, storage: getDocumentStorage(), ocr: getOcrProvider(), limits: getProcessingLimits(), log };
}

/**
 * Process / retry / reprocess — one action; the core decides from the
 * current processing_status. Runs inside the request (admin-triggered, one
 * document at a time, bounded by DOCUMENT_PROCESSING_TIMEOUT_MS).
 */
export async function processDocumentAction(input: { documentId: string }): Promise<ProcessResult> {
  let ctx: ProcessingContext;
  try {
    ctx = await processingContext();
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) return { ok: false, code: "unavailable", message: DENIED };
    log("context_failed", { error: String(e) });
    return { ok: false, code: "unavailable", message: PROCESSING_MESSAGES.unavailable };
  }
  const result = await processDocumentForAdmin(ctx, input?.documentId);
  revalidatePath("/admin/documents");
  revalidatePath(`/admin/documents/${String(input?.documentId ?? "")}`);
  return result;
}
