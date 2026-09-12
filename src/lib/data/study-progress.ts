import "server-only";

import type { Tables } from "@/types/database";

import { DataError, type DbClient } from "./types";

/**
 * Phase 16 — `study_progress` (explicit study-workflow completions).
 * Own rows only via RLS; timestamps are DB defaults (never client-supplied).
 */
export type StudyProgressRow = Tables<"study_progress">;

export interface StudyProgressInsert {
  userId: string;
  taskType: string | null;
  taskKey: string;
  subjectId: string | null;
  moduleId: string | null;
}

/**
 * Idempotent per (user, task_key, UTC day): returns `{ created: false }` when
 * today's completion already exists (unique violation 23505 or a concurrent
 * insert), so retries/double-clicks never duplicate history.
 */
export async function recordStudyTaskCompletion(db: DbClient, input: StudyProgressInsert): Promise<{ row: StudyProgressRow; created: boolean }> {
  const { data, error } = await db
    .from("study_progress")
    .insert({ user_id: input.userId, activity_type: "study_task", task_type: input.taskType, task_key: input.taskKey, subject_id: input.subjectId, module_id: input.moduleId })
    .select()
    .single();
  if (!error) return { row: data, created: true };
  if (error.code !== "23505") throw new DataError(error.message, error.code);
  const existing = await getTodayCompletion(db, input.userId, input.taskKey);
  if (!existing) throw new DataError(error.message, error.code);
  return { row: existing, created: false };
}

export async function getTodayCompletion(db: DbClient, userId: string, taskKey: string): Promise<StudyProgressRow | null> {
  const { data, error } = await db.from("study_progress").select("*").eq("user_id", userId).eq("task_key", taskKey).eq("completed_on", utcToday()).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Undo today's completion of a task. Returns whether a row was removed. */
export async function removeTodayCompletion(db: DbClient, userId: string, taskKey: string): Promise<boolean> {
  const { data, error } = await db.from("study_progress").delete().eq("user_id", userId).eq("task_key", taskKey).eq("completed_on", utcToday()).select("id");
  if (error) throw new DataError(error.message, error.code);
  return (data?.length ?? 0) > 0;
}

/** Task keys the user completed today (drives the planner's done state). */
export async function listTodayCompletedTaskKeys(db: DbClient, userId: string): Promise<string[]> {
  const { data, error } = await db.from("study_progress").select("task_key").eq("user_id", userId).eq("completed_on", utcToday());
  if (error) throw new DataError(error.message, error.code);
  return data.map((r) => r.task_key);
}

/** Most recent completions, newest first, bounded. */
export async function listStudyProgress(db: DbClient, params: { userId: string; since?: string; limit: number }): Promise<StudyProgressRow[]> {
  let query = db.from("study_progress").select("*").eq("user_id", params.userId);
  if (params.since) query = query.gte("completed_at", params.since);
  const { data, error } = await query.order("completed_at", { ascending: false }).limit(params.limit);
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}
