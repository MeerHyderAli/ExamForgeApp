import "server-only";

import type { Quiz, QuizAttempt, QuizAttemptAnswer, QuizInsert } from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * `quizzes` / `quiz_attempts` data access. Users only ever see their own
 * rows (RLS). Quiz generation arrives in Phase 8 — this layer just persists.
 */

function asQuiz<T extends { difficulty: string; quiz_data: unknown }>(row: T) {
  return row as unknown as Omit<T, "difficulty" | "quiz_data"> & Quiz;
}

function asAttempt<T extends { answers: unknown }>(row: T) {
  return row as unknown as Omit<T, "answers"> & QuizAttempt;
}

export async function createQuiz(db: DbClient, input: QuizInsert): Promise<Quiz> {
  const { data, error } = await db.from("quizzes").insert(input).select().single();
  if (error) throw new DataError(error.message, error.code);
  return asQuiz(data);
}

export async function getQuiz(db: DbClient, quizId: string): Promise<Quiz | null> {
  const { data, error } = await db.from("quizzes").select("*").eq("id", quizId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? asQuiz(data) : null;
}

/** Most recent quizzes first (for the dashboard / history). */
export async function listQuizzes(
  db: DbClient,
  params: { userId: string; limit?: number }
): Promise<Quiz[]> {
  const { data, error } = await db
    .from("quizzes")
    .select("*")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 20);
  if (error) throw new DataError(error.message, error.code);
  return data.map(asQuiz);
}

export async function deleteQuiz(db: DbClient, quizId: string): Promise<void> {
  const { error } = await db.from("quizzes").delete().eq("id", quizId);
  if (error) throw new DataError(error.message, error.code);
}

/** Number of quizzes the user generated since `since` (for daily usage limits). */
export async function countQuizzesSince(
  db: DbClient,
  params: { userId: string; since: Date }
): Promise<number> {
  const { count, error } = await db
    .from("quizzes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", params.userId)
    .gte("created_at", params.since.toISOString());
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Attempts
// ---------------------------------------------------------------------------

/** Starts an attempt (in progress until `completeQuizAttempt`). */
export async function createQuizAttempt(
  db: DbClient,
  input: { quizId: string; userId: string; totalQuestions: number }
): Promise<QuizAttempt> {
  const { data, error } = await db
    .from("quiz_attempts")
    .insert({
      quiz_id: input.quizId,
      user_id: input.userId,
      total_questions: input.totalQuestions,
    })
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return asAttempt(data);
}

/** Records the final score and answers for an attempt. */
export async function completeQuizAttempt(
  db: DbClient,
  attemptId: string,
  result: { score: number; answers: QuizAttemptAnswer[] }
): Promise<QuizAttempt> {
  const { data, error } = await db
    .from("quiz_attempts")
    .update({
      score: result.score,
      answers: result.answers,
      completed_at: new Date().toISOString(),
    })
    .eq("id", attemptId)
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return asAttempt(data);
}

export async function listQuizAttempts(
  db: DbClient,
  params: { userId: string; quizId?: string; limit?: number }
): Promise<QuizAttempt[]> {
  let query = db
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 20);
  if (params.quizId) query = query.eq("quiz_id", params.quizId);

  const { data, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return data.map(asAttempt);
}
