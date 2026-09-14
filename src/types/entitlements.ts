/**
 * Provider-neutral authorization vocabulary for plans and feature access.
 *
 * This module intentionally contains no payment-provider or product data.
 * A billing interval/product can map to a plan, but never grants access by
 * itself. Server code resolves this vocabulary from trusted subscription data.
 */

export const PLANS = ["FREE", "PLUS"] as const;
export type Plan = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED", "PAUSED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const ENTITLEMENTS = [
  "ADS_ENABLED",
  "PREMIUM_RESOURCES",
  "RESOURCE_ON_DEMAND",
  "PRIORITY_RESOURCE_REQUESTS",
  "PRIORITY_SUPPORT",
  "ADVANCED_ANALYTICS",
  "AI_ANSWER_LIMIT",
  "AI_QUIZ_LIMIT",
  "AI_ASSISTANT_LIMIT",
  "EXAM_SIMULATION_LIMIT",
] as const;
export type Entitlement = (typeof ENTITLEMENTS)[number];

export const BOOLEAN_ENTITLEMENTS = [
  "ADS_ENABLED",
  "PREMIUM_RESOURCES",
  "RESOURCE_ON_DEMAND",
  "PRIORITY_RESOURCE_REQUESTS",
  "PRIORITY_SUPPORT",
  "ADVANCED_ANALYTICS",
] as const satisfies readonly Entitlement[];
export type BooleanEntitlement = (typeof BOOLEAN_ENTITLEMENTS)[number];

export const LIMIT_ENTITLEMENTS = [
  "AI_ANSWER_LIMIT",
  "AI_QUIZ_LIMIT",
  "AI_ASSISTANT_LIMIT",
  "EXAM_SIMULATION_LIMIT",
] as const satisfies readonly Entitlement[];
export type LimitEntitlement = (typeof LIMIT_ENTITLEMENTS)[number];

/** Explicitly represents no independent limit; never use a numeric sentinel. */
export const UNLIMITED = "UNLIMITED" as const;
export type Unlimited = typeof UNLIMITED;
export type EntitlementLimit = number | Unlimited;

export type EntitlementValues = {
  [K in BooleanEntitlement]: boolean;
} & {
  [K in LimitEntitlement]: EntitlementLimit;
};

/** Stable, client-safe entitlement DTO. It deliberately contains no provider id/product/price. */
export interface EntitlementSnapshot {
  plan: Plan;
  /** Why this plan is in effect. `free` is also the safe failure default. */
  source: "free" | "subscription";
  /** Present only when a syntactically valid subscription record was observed. */
  subscriptionStatus: SubscriptionStatus | null;
  entitlements: EntitlementValues;
}

/** A safe account-facing projection, never raw payment-provider data. */
export interface SubscriptionSummary {
  plan: Plan;
  /** Null only for legacy/provider-neutral records created before an offer was known. */
  billingInterval: "MONTHLY" | "SEMESTER" | "ANNUAL" | null;
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  cancelAtPeriodEnd: boolean;
}

export function isUnlimited(value: EntitlementLimit): value is Unlimited {
  return value === UNLIMITED;
}

/** Central boolean feature gate. Callers must receive a server-resolved snapshot. */
export function hasEntitlement(snapshot: EntitlementSnapshot, entitlement: BooleanEntitlement): boolean {
  return snapshot.entitlements[entitlement];
}
