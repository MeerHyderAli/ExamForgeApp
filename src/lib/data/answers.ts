import "server-only";

import type { GeneratedAnswer, GeneratedAnswerInsert } from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * `generated_answers` data access. Users only ever see their own rows (RLS).
 * AI generation itself arrives in Phase 7 — this layer just persists results.
 */

function asGeneratedAnswer<T extends { marks: number; mode: string }>(row: T) {
  // marks / mode are constrained by the database CHECKs; narrow the types.
  return row as unknown as Omit<T, "marks" | "mode"> & GeneratedAnswer;
}

export async function createGeneratedAnswer(
  db: DbClient,
  input: GeneratedAnswerInsert
): Promise<GeneratedAnswer> {
  const { data, error } = await db.from("generated_answers").insert(input).select().single();
  if (error) throw new DataError(error.message, error.code);
  return asGeneratedAnswer(data);
}

export async function getGeneratedAnswer(
  db: DbClient,
  answerId: string
): Promise<GeneratedAnswer | null> {
  const { data, error } = await db
    .from("generated_answers")
    .select("*")
    .eq("id", answerId)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? asGeneratedAnswer(data) : null;
}

/** Most recent answers first (for the dashboard / history). */
export async function listGeneratedAnswers(
  db: DbClient,
  params: { userId: string; limit?: number }
): Promise<GeneratedAnswer[]> {
  const { data, error } = await db
    .from("generated_answers")
    .select("*")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 20);
  if (error) throw new DataError(error.message, error.code);
  return data.map(asGeneratedAnswer);
}

export async function deleteGeneratedAnswer(db: DbClient, answerId: string): Promise<void> {
  const { error } = await db.from("generated_answers").delete().eq("id", answerId);
  if (error) throw new DataError(error.message, error.code);
}

/** Number of answers the user generated since `since` (for daily usage limits). */
export async function countGeneratedAnswersSince(
  db: DbClient,
  params: { userId: string; since: Date }
): Promise<number> {
  const { count, error } = await db
    .from("generated_answers")
    .select("id", { count: "exact", head: true })
    .eq("user_id", params.userId)
    .gte("created_at", params.since.toISOString());
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}
