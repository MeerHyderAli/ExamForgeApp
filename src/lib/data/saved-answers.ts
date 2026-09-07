import "server-only";

import type { GeneratedAnswer, SavedAnswer, SavedAnswerWithDetails } from "@/types";

import { DataError, UNIQUE_VIOLATION, type DbClient } from "./types";

/**
 * `saved_answers` (bookmarks) data access. A user can only bookmark their
 * own generated answers, and only once (RLS + unique constraint).
 */

/**
 * Saves an answer. Returns `{ created: false }` when it was already saved
 * (the unique constraint fires) instead of throwing.
 */
export async function saveAnswer(
  db: DbClient,
  input: { userId: string; generatedAnswerId: string }
): Promise<{ created: boolean; saved: SavedAnswer | null }> {
  const { data, error } = await db
    .from("saved_answers")
    .insert({ user_id: input.userId, generated_answer_id: input.generatedAnswerId })
    .select()
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return { created: false, saved: null };
    throw new DataError(error.message, error.code);
  }
  return { created: true, saved: data };
}

/** Removes a bookmark (the generated answer itself is kept). */
export async function unsaveAnswer(
  db: DbClient,
  input: { userId: string; generatedAnswerId: string }
): Promise<void> {
  const { error } = await db
    .from("saved_answers")
    .delete()
    .eq("user_id", input.userId)
    .eq("generated_answer_id", input.generatedAnswerId);
  if (error) throw new DataError(error.message, error.code);
}

/** Saved answers with their full generated answer, newest bookmark first. */
export async function listSavedAnswers(
  db: DbClient,
  params: { userId: string; limit?: number }
): Promise<SavedAnswerWithDetails[]> {
  const { data, error } = await db
    .from("saved_answers")
    .select("*, generated_answer:generated_answers!inner(*)")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 50);
  if (error) throw new DataError(error.message, error.code);

  return data.map((row) => ({
    ...row,
    // marks / mode are constrained by database CHECKs; narrow the types.
    generated_answer: row.generated_answer as unknown as GeneratedAnswer,
  }));
}

/** IDs of the user's saved answers, for rendering "saved" badges in lists. */
export async function listSavedAnswerIds(db: DbClient, userId: string): Promise<Set<string>> {
  const { data, error } = await db
    .from("saved_answers")
    .select("generated_answer_id")
    .eq("user_id", userId);
  if (error) throw new DataError(error.message, error.code);
  return new Set(data.map((r) => r.generated_answer_id));
}

/** Total bookmarks for the user (HEAD request, no rows). */
export async function countSavedAnswers(db: DbClient, userId: string): Promise<number> {
  const { count, error } = await db
    .from("saved_answers")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}
