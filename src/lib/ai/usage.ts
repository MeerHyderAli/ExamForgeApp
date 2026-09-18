import "server-only";

import type { EntitlementLimit } from "@/types/entitlements";
import { isUnlimited, UNLIMITED } from "@/types/entitlements";
import { getEntitlementLimit, getMyEntitlements } from "@/lib/entitlements";
import type { DbClient } from "@/lib/data/types";

import { getAiConfig, type AiConfig } from "./config";
import { DataError } from "@/lib/data/types";

/**
 * Per-user rolling-24-hour usage tracking, backed only by the append-only
 * `ai_usage` table. Plan resolution selects a limit but never creates a
 * second usage counter; the Assistant continues to share the answer bucket
 * and Exam Simulation continues to share the quiz bucket.
 */

export type AiUsageOperation = "answer" | "quiz";
/** Which entitlement supplies the limit; tracker rows remain answer|quiz only. */
export type AiUsageEntitlement = "answer" | "assistant" | "quiz" | "exam";

export interface AiUsageStatus {
  operation: AiUsageOperation;
  used: number;
  limit: EntitlementLimit;
  remaining: EntitlementLimit;
  allowed: boolean;
  /** Start of the rolling window that was counted. */
  windowStart: string;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Existing free-plan defaults, retained for safe fallback and unit callers. */
export function usageLimitFor(operation: AiUsageOperation, config: AiConfig = getAiConfig()): number {
  return operation === "answer" ? config.maxAnswersPerDay : config.maxQuizzesPerDay;
}

function quotaFor(entitlement: AiUsageEntitlement, snapshot: Awaited<ReturnType<typeof getMyEntitlements>>): EntitlementLimit {
  switch (entitlement) {
    case "assistant":
      return getEntitlementLimit(snapshot, "AI_ASSISTANT_LIMIT");
    case "exam":
      return getEntitlementLimit(snapshot, "EXAM_SIMULATION_LIMIT");
    case "quiz":
      return getEntitlementLimit(snapshot, "AI_QUIZ_LIMIT");
    default:
      return getEntitlementLimit(snapshot, "AI_ANSWER_LIMIT");
  }
}

/**
 * Counts the established `ai_usage` rows then obtains its allowed limit from
 * the server entitlement resolver. Resolver faults fail closed to the Free
 * values inside getMyEntitlements(), so a bad client plan can never increase
 * access. The usage query itself still fails visibly when unavailable.
 */
export async function checkAiUsage(
  db: DbClient,
  userId: string,
  operation: AiUsageOperation,
  config: AiConfig = getAiConfig(),
  entitlement: AiUsageEntitlement = operation
): Promise<AiUsageStatus> {
  const windowStart = new Date(Date.now() - WINDOW_MS).toISOString();
  // The count and entitlement RPC are independent, authenticated server reads.
  // Starting both together removes one Supabase round-trip from every initial
  // AI usage display/check while retaining the same fail-closed resolver.
  const [usageCount, snapshot] = await Promise.all([
    db
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("operation", operation)
      .gte("created_at", windowStart),
    getMyEntitlements(db, config),
  ]);
  if (usageCount.error) throw new DataError(usageCount.error.message, usageCount.error.code);

  const used = usageCount.count ?? 0;
  const limit = quotaFor(entitlement, snapshot);
  return isUnlimited(limit)
    ? { operation, used, limit: UNLIMITED, remaining: UNLIMITED, allowed: true, windowStart }
    : { operation, used, limit, remaining: Math.max(0, limit - used), allowed: used < limit, windowStart };
}

/** Builds the post-success status without duplicating quota/counter logic in features. */
export function recordAiUsageStatus(usage: AiUsageStatus): AiUsageStatus {
  const used = usage.used + 1;
  if (isUnlimited(usage.limit)) return { ...usage, used, remaining: UNLIMITED, allowed: true };
  return { ...usage, used, remaining: Math.max(0, usage.limit - used), allowed: used < usage.limit };
}

/** Record one successful generation in the sole established tracker. */
export async function recordAiUsage(db: DbClient, userId: string, operation: AiUsageOperation): Promise<void> {
  const { error } = await db.from("ai_usage").insert({ user_id: userId, operation });
  if (error) throw new DataError(error.message, error.code);
}
