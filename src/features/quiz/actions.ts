"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { generateQuizForUser, submitQuizForUser, type GenerateQuizResult, type SubmitQuizResult } from "./core";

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
