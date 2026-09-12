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

export async function getQuizAttempt(db: DbClient, attemptId: string): Promise<QuizAttempt | null> {
  const { data, error } = await db.from("quiz_attempts").select("*").eq("id", attemptId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? asAttempt(data) : null;
}

/**
 * Phase 15 (exam mode): persists progress on an IN-PROGRESS attempt. The
 * `completed_at IS NULL` guard makes a completed attempt immutable; returns
 * null when nothing was updated (already completed / not visible).
 */
export async function saveQuizAttemptProgress(db: DbClient, attemptId: string, answers: QuizAttemptAnswer[]): Promise<QuizAttempt | null> {
  const { data, error } = await db.from("quiz_attempts").update({ answers }).eq("id", attemptId).is("completed_at", null).select().maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? asAttempt(data) : null;
}

/**
 * Phase 15: completes an attempt exactly once. Same write as
 * `completeQuizAttempt` but guarded by `completed_at IS NULL`, so a second
 * submission (double click, retry, reload) returns null instead of
 * rewriting the score.
 */
export async function completeQuizAttemptOnce(db: DbClient, attemptId: string, result: { score: number; answers: QuizAttemptAnswer[] }): Promise<QuizAttempt | null> {
  const { data, error } = await db
    .from("quiz_attempts")
    .update({ score: result.score, answers: result.answers, completed_at: new Date().toISOString() })
    .eq("id", attemptId)
    .is("completed_at", null)
    .select()
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? asAttempt(data) : null;
}

/** In-progress attempts (exam mode is the only flow that leaves attempts open). */
export async function listInProgressAttempts(db: DbClient, params: { userId: string; limit?: number }): Promise<QuizAttempt[]> {
  const { data, error } = await db
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", params.userId)
    .is("completed_at", null)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 5);
  if (error) throw new DataError(error.message, error.code);
  return data.map(asAttempt);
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

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

/** Quiz metadata for lists — no question payload. */
export interface RecentQuiz {
  id: string;
  difficulty: string;
  question_count: number;
  created_at: string;
  subject: { id: string; name: string; code: string | null } | null;
  module: { id: string; name: string; number: number } | null;
  /** Best completed attempt, if any. */
  best_attempt: { score: number; total_questions: number; completed_at: string } | null;
}

/**
 * Most recent quizzes with subject/module labels and the best completed
 * attempt. One query (attempts are embedded), no quiz_data payload.
 */
export async function listRecentQuizzes(
  db: DbClient,
  params: { userId: string; limit?: number }
): Promise<RecentQuiz[]> {
  const { data, error } = await db
    .from("quizzes")
    .select(
      // see answers.ts: two FK paths to modules → hint the plain one.
      "id, difficulty, question_count, created_at, subject:subjects(id, name, code), module:modules!quizzes_module_id_fkey(id, name, number), quiz_attempts(score, total_questions, completed_at)"
    )
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 5);
  if (error) throw new DataError(error.message, error.code);

  return data.map(({ quiz_attempts, ...quiz }) => {
    const completed = quiz_attempts.filter(
      (a): a is typeof a & { completed_at: string } => a.completed_at !== null
    );
    const best = completed.sort((a, b) => b.score - a.score)[0] ?? null;
    return { ...quiz, best_attempt: best };
  });
}

/** Number of quizzes the user has completed at least once. */
export async function countCompletedQuizzes(db: DbClient, userId: string): Promise<number> {
  const { data, error } = await db
    .from("quiz_attempts")
    .select("quiz_id")
    .eq("user_id", userId)
    .not("completed_at", "is", null);
  if (error) throw new DataError(error.message, error.code);
  return new Set(data.map((r) => r.quiz_id)).size;
}
