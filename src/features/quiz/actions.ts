"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { generateQuizForUser, submitQuizForUser, type GenerateQuizResult, type SubmitQuizResult } from "./core";
import { saveExamAnswerForUser, startExamForUser, submitExamForUser, type SaveExamAnswerResult, type StartExamResult, type SubmitExamResult } from "./exam";

export type { ActiveQuiz, GenerateQuizResult, QuizResult, ReviewQuestion, SubmitQuizResult } from "./core";

/** Thin "use server" wrappers: session → onboarding → RLS client → core. */

export async function generateQuizAction(raw: unknown): Promise<GenerateQuizResult> {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const result = await generateQuizForUser({ user, profile, db }, raw);
  if (result.ok) revalidatePath("/dashboard");
  return result;
}

export async function submitQuizAction(raw: unknown): Promise<SubmitQuizResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await submitQuizForUser({ user, db }, raw);
  if (result.ok) revalidatePath("/dashboard");
  return result;
}

// ---------------------------------------------------------------- Phase 15: exam mode

export type { ActiveExam, ExamResult, LoadExamResult, SaveExamAnswerResult, StartExamResult, SubmitExamResult } from "./exam";

export async function startExamAction(raw: unknown): Promise<StartExamResult> {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const result = await startExamForUser({ user, profile, db }, raw);
  if (result.ok) revalidatePath("/dashboard");
  return result;
}

export async function saveExamAnswerAction(raw: unknown): Promise<SaveExamAnswerResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  return saveExamAnswerForUser({ user, db }, raw);
}

export async function submitExamAction(raw: unknown): Promise<SubmitExamResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await submitExamForUser({ user, db }, raw);
  if (result.ok) revalidatePath("/dashboard");
  return result;
}
