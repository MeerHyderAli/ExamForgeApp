"use server";

import { revalidatePath } from "next/cache";

import { AdminAccessDeniedError, requireAdminActor } from "@/features/admin/guards";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import {
  archiveQuestionsForAdmin,
  createQuestionForAdmin,
  deleteDraftQuestionsForAdmin,
  generateQuestionsForAdmin,
  listMyImportantQuestions,
  loadGenerationSources,
  publishQuestionsForAdmin,
  unpublishQuestionsForAdmin,
  updateQuestionForAdmin,
  type AdminQuestionContext,
  type BulkResult,
  type DeleteResult,
  type GenerateResult,
  type GenerationSourcesResult,
  type QuestionResult,
  type StudentQuestionsResult,
} from "./core";
import { IMPORTANT_QUESTION_MESSAGES } from "./errors";

export type { BulkResult, DeleteResult, GenerateResult, GenerationSourcesResult, QuestionResult, StudentQuestionsResult };

/**
 * Important-question server actions (Phase 11C). Every admin action
 * independently requires an admin actor; student actions require an
 * onboarded user and take the scope from the session profile — never from
 * the client.
 */

function log(event: string, details?: Record<string, unknown>) {
  console.error(`[important-questions] ${event}`, details ?? {});
}

async function adminContext(): Promise<AdminQuestionContext> {
  const { user } = await requireAdminActor();
  const db = await createClient();
  return { user: { id: user.id }, db, log };
}

const denied = { ok: false as const, code: "unauthorized" as const, message: IMPORTANT_QUESTION_MESSAGES.unauthorized };
const unavailable = { ok: false as const, code: "unavailable" as const, message: IMPORTANT_QUESTION_MESSAGES.unavailable };

async function withAdmin<T>(run: (ctx: AdminQuestionContext) => Promise<T>): Promise<T | typeof denied | typeof unavailable> {
  let ctx: AdminQuestionContext;
  try {
    ctx = await adminContext();
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) return denied;
    log("context_failed", { error: String(e) });
    return unavailable;
  }
  return run(ctx);
}

function revalidateAdmin(extra: string[] = []) {
  revalidatePath("/admin");
  revalidatePath("/admin/important-questions");
  revalidatePath("/important-questions");
  for (const p of extra) revalidatePath(p);
}

export async function createImportantQuestionAction(input: unknown): Promise<QuestionResult> {
  const r = await withAdmin((ctx) => createQuestionForAdmin(ctx, input));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function updateImportantQuestionAction(input: unknown): Promise<QuestionResult> {
  const r = await withAdmin((ctx) => updateQuestionForAdmin(ctx, input));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function publishImportantQuestionsAction(input: { ids: string[] }): Promise<BulkResult> {
  const r = await withAdmin((ctx) => publishQuestionsForAdmin(ctx, input?.ids));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function archiveImportantQuestionsAction(input: { ids: string[] }): Promise<BulkResult> {
  const r = await withAdmin((ctx) => archiveQuestionsForAdmin(ctx, input?.ids));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function unpublishImportantQuestionsAction(input: { ids: string[] }): Promise<BulkResult> {
  const r = await withAdmin((ctx) => unpublishQuestionsForAdmin(ctx, input?.ids));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function deleteDraftImportantQuestionsAction(input: { ids: string[] }): Promise<DeleteResult> {
  const r = await withAdmin((ctx) => deleteDraftQuestionsForAdmin(ctx, input));
  if (r.ok) revalidateAdmin();
  return r;
}

export async function loadGenerationSourcesAction(input: unknown): Promise<GenerationSourcesResult> {
  return withAdmin((ctx) => loadGenerationSources(ctx, input));
}

/** Runs the whole generation inside the request (bounded by the AI request timeout). */
export async function generateImportantQuestionsAction(input: unknown): Promise<GenerateResult> {
  const r = await withAdmin((ctx) => generateQuestionsForAdmin(ctx, input));
  revalidateAdmin(["/admin/important-questions/generate"]);
  return r;
}

/** Student: published questions in the caller's own scope, narrowed by validated filters. */
export async function listMyImportantQuestionsAction(input: unknown): Promise<StudentQuestionsResult> {
  try {
    const { profile } = await requireOnboardedUser();
    const db = await createClient();
    return listMyImportantQuestions(
      { db, scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id } },
      input
    );
  } catch {
    return { ok: false, message: IMPORTANT_QUESTION_MESSAGES.unavailable };
  }
}
