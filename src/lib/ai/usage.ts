import "server-only";

import type { DbClient } from "@/lib/data/types";
import { DataError } from "@/lib/data/types";

import { getAiConfig, type AiConfig } from "./config";

/**
 * Per-user daily usage limits, backed by the append-only `ai_usage` table.
 *
 * "Daily" is a rolling 24-hour window (timezone-neutral, no midnight
 * bursts). The regular RLS-scoped server client is used — a user can only
 * ever count or insert their own rows; no service role involved.
 *
 * Intended call pattern (Phase 7/8 server actions):
 *   const status = await checkAiUsage(db, userId, "answer");
 *   if (!status.allowed) return { error: "limit" };
 *   await recordAiUsage(db, userId, "answer");   // before calling the AI
 *   const result = await generateAnswer(...);
 */

export type AiUsageOperation = "answer" | "quiz";

export interface AiUsageStatus {
  operation: AiUsageOperation;
  used: number;
  limit: number;
  remaining: number;
  allowed: boolean;
  /** Start of the rolling window that was counted. */
  windowStart: string;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

export function usageLimitFor(operation: AiUsageOperation, config: AiConfig = getAiConfig()): number {
  return operation === "answer" ? config.maxAnswersPerDay : config.maxQuizzesPerDay;
}

export async function checkAiUsage(
  db: DbClient,
  userId: string,
  operation: AiUsageOperation,
  config: AiConfig = getAiConfig()
): Promise<AiUsageStatus> {
  const windowStart = new Date(Date.now() - WINDOW_MS).toISOString();
  const { count, error } = await db
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("operation", operation)
    .gte("created_at", windowStart);
  if (error) throw new DataError(error.message, error.code);

  const used = count ?? 0;
  const limit = usageLimitFor(operation, config);
  return { operation, used, limit, remaining: Math.max(0, limit - used), allowed: used < limit, windowStart };
}

/** Record one attempt. Call BEFORE invoking the provider so failures count too. */
export async function recordAiUsage(db: DbClient, userId: string, operation: AiUsageOperation): Promise<void> {
  const { error } = await db.from("ai_usage").insert({ user_id: userId, operation });
  if (error) throw new DataError(error.message, error.code);
}
