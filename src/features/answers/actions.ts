"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { listSubjects } from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";
import type { Module, Subject } from "@/types";

import { ASK_ERROR_MESSAGES } from "./errors";
import {
  generateAnswerForUser,
  listModulesForProfile,
  toggleSavedAnswer,
  type AskResult,
  type ListResult,
  type ToggleSaveResult,
} from "./generate";

import { deleteAnswerForUser, type DeleteAnswerResult } from "./library";

export type { AskResult, GeneratedAnswerView, AskContextSummary, ListResult, ToggleSaveResult } from "./generate";
export type { DeleteAnswerResult } from "./library";

/**
 * Ask AI server actions — thin wrappers that resolve the request context
 * (session → onboarding → RLS-scoped client) and delegate to `generate.ts`.
 * The user id always comes from the session, never from the form.
 */

export async function generateAnswerAction(raw: unknown): Promise<AskResult> {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const result = await generateAnswerForUser({ user, profile, db }, raw);
  if (result.ok && result.result.persisted) revalidatePath("/dashboard");
  return result;
}

export async function fetchModulesForSubject(subjectId: string): Promise<ListResult<Module>> {
  const { profile } = await requireOnboardedUser();
  const db = await createClient();
  return listModulesForProfile({ profile, db }, subjectId);
}

/** Subjects for the signed-in user's semester (first paint is server-rendered; this is for retries). */
export async function fetchMySubjects(): Promise<ListResult<Subject>> {
  const { profile } = await requireOnboardedUser();
  if (!profile.semester_id) return { ok: true, items: [] };
  try {
    const db = await createClient();
    return { ok: true, items: await listSubjects(db, { semesterId: profile.semester_id }) };
  } catch {
    return { ok: false, message: ASK_ERROR_MESSAGES.unavailable };
  }
}

export async function toggleSavedAnswerAction(input: {
  generatedAnswerId: string;
  saved: boolean;
}): Promise<ToggleSaveResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await toggleSavedAnswer({ user, db }, input);
  if (result.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/answers");
    revalidatePath("/saved");
  }
  return result;
}

/** Phase 9: delete one of the caller's answers (saved rows cascade). */
export async function deleteAnswerAction(answerId: string): Promise<DeleteAnswerResult> {
  await requireOnboardedUser(); // session + onboarding; RLS scopes the delete
  const db = await createClient();
  const result = await deleteAnswerForUser({ db }, answerId);
  if (result.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/answers");
    revalidatePath("/saved");
  }
  return result;
}
