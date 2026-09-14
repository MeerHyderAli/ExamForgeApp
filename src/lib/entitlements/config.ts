import type { EntitlementLimit, EntitlementSnapshot, EntitlementValues, Plan } from "@/types/entitlements";
import { UNLIMITED } from "@/types/entitlements";

/** Free limits remain sourced from the established AI configuration. */
export interface FreeUsageLimits {
  answersPerDay: number;
  quizzesPerDay: number;
}

/**
 * Authorization definitions only. Prices and billing intervals deliberately do
 * not appear here: payment products map to a plan in a future billing layer.
 */
export function planEntitlements(plan: Plan, free: FreeUsageLimits): EntitlementValues {
  const freeValues: EntitlementValues = {
    ADS_ENABLED: true,
    PREMIUM_RESOURCES: false,
    RESOURCE_ON_DEMAND: false,
    PRIORITY_RESOURCE_REQUESTS: false,
    PRIORITY_SUPPORT: false,
    ADVANCED_ANALYTICS: false,
    AI_ANSWER_LIMIT: free.answersPerDay,
    AI_QUIZ_LIMIT: free.quizzesPerDay,
    // Assistant intentionally shares the existing answer tracker/limit.
    AI_ASSISTANT_LIMIT: free.answersPerDay,
    // Exam generation already shares the quiz tracker. This is the same
    // free limit, not a second counter or an additional free allowance.
    EXAM_SIMULATION_LIMIT: free.quizzesPerDay,
  };
  if (plan === "FREE") return freeValues;
  return {
    ...freeValues,
    ADS_ENABLED: false,
    PREMIUM_RESOURCES: true,
    RESOURCE_ON_DEMAND: true,
    PRIORITY_RESOURCE_REQUESTS: true,
    PRIORITY_SUPPORT: true,
    ADVANCED_ANALYTICS: true,
    AI_ANSWER_LIMIT: UNLIMITED,
    AI_QUIZ_LIMIT: UNLIMITED,
    AI_ASSISTANT_LIMIT: UNLIMITED,
    EXAM_SIMULATION_LIMIT: UNLIMITED,
  };
}

export function freeEntitlementSnapshot(free: FreeUsageLimits): EntitlementSnapshot {
  return {
    plan: "FREE",
    source: "free",
    subscriptionStatus: null,
    entitlements: planEntitlements("FREE", free),
  };
}

/** Central numeric/unlimited entitlement accessor for server-resolved snapshots. */
export function getEntitlementLimit(snapshot: EntitlementSnapshot, key: "AI_ANSWER_LIMIT" | "AI_QUIZ_LIMIT" | "AI_ASSISTANT_LIMIT" | "EXAM_SIMULATION_LIMIT"): EntitlementLimit {
  return snapshot.entitlements[key];
}
