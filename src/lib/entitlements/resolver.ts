import "server-only";

import { getAiConfig, type AiConfig } from "@/lib/ai/config";
import type { DbClient } from "@/lib/data/types";
import {
  PLANS,
  SUBSCRIPTION_STATUSES,
  type EntitlementSnapshot,
  type Plan,
  type SubscriptionStatus,
  type SubscriptionSummary,
} from "@/types/entitlements";

import { freeEntitlementSnapshot, planEntitlements, type FreeUsageLimits } from "./config";

/** Raw, deliberately untrusted response from the database security-definer RPC. */
export interface EntitlementSourceRow {
  subscription_plan: unknown;
  subscription_status: unknown;
  subscription_starts_at: unknown;
  subscription_ends_at: unknown;
}

type SubscriptionRow = {
  plan: Plan;
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string;
};

/**
 * Keeps Phase 26's Free fallback intact while allowing optional integrations
 * (advertising) to distinguish a confirmed Free state from an unavailable or
 * malformed entitlement source. Feature authorization still consumes only the
 * snapshot and therefore keeps the existing fail-closed semantics.
 */
export interface EntitlementResolution {
  snapshot: EntitlementSnapshot;
  established: boolean;
}

function freeLimits(config: AiConfig): FreeUsageLimits {
  return { answersPerDay: config.maxAnswersPerDay, quizzesPerDay: config.maxQuizzesPerDay };
}

function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value);
}

function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
  return typeof value === "string" && (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

/** Returns ISO text only for a real timestamp. Invalid/missing timestamps never grant. */
function validTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? value : null;
}

function parseSubscription(row: unknown): SubscriptionRow | null {
  if (!row || typeof row !== "object") return null;
  const source = row as Partial<EntitlementSourceRow>;
  if (!isPlan(source.subscription_plan) || !isSubscriptionStatus(source.subscription_status)) return null;
  const startsAt = validTimestamp(source.subscription_starts_at);
  const endsAt = validTimestamp(source.subscription_ends_at);
  if (!startsAt || !endsAt) return null;
  return { plan: source.subscription_plan, status: source.subscription_status, startsAt, endsAt };
}

function isCurrentlyEntitling(subscription: SubscriptionRow, now: Date): boolean {
  // Only an in-period paid/trial state can confer Plus. Every other lifecycle
  // state is deliberately Free, including PAST_DUE and PAUSED.
  return (
    subscription.plan === "PLUS" &&
    (subscription.status === "TRIALING" || subscription.status === "ACTIVE") &&
    new Date(subscription.startsAt).getTime() <= now.getTime() &&
    new Date(subscription.endsAt).getTime() > now.getTime()
  );
}

/**
 * Pure, fail-closed resolver. Tests can pass malformed, forged or expired
 * values directly; production gets its row only from get_my_entitlement_state.
 */
export function resolveEntitlements(
  source: unknown,
  config: AiConfig = getAiConfig(),
  now: Date = new Date()
): EntitlementSnapshot {
  const free = freeEntitlementSnapshot(freeLimits(config));
  if (!source || !Number.isFinite(now.getTime())) return free;
  const subscription = parseSubscription(source);
  if (!subscription || !isCurrentlyEntitling(subscription, now)) return free;
  return {
    plan: "PLUS",
    source: "subscription",
    subscriptionStatus: subscription.status,
    entitlements: planEntitlements("PLUS", freeLimits(config)),
  };
}

/**
 * Server resolver. The RPC derives the account from auth.uid(); this function
 * accepts no caller-supplied plan, status or user id. Any DB/RPC anomaly falls
 * back to the same Free snapshot rather than failing open.
 */
function isEstablishedEntitlementSource(source: unknown): source is EntitlementSourceRow {
  if (!source || typeof source !== "object") return false;
  const row = source as Partial<EntitlementSourceRow>;
  // A no-subscription row is the exact all-null projection emitted by the
  // security-definer RPC. It is a confirmed Free account, unlike an absent or
  // malformed RPC response.
  if (
    row.subscription_plan === null &&
    row.subscription_status === null &&
    row.subscription_starts_at === null &&
    row.subscription_ends_at === null
  ) {
    return true;
  }
  return parseSubscription(source) !== null;
}

/**
 * Server resolver result with source-integrity information for optional,
 * privacy-sensitive integrations. Do not use `established` to authorize
 * product features; use the existing snapshot helpers instead.
 */
export async function getMyEntitlementResolution(
  db: DbClient,
  config: AiConfig = getAiConfig(),
  now: Date = new Date()
): Promise<EntitlementResolution> {
  const free = freeEntitlementSnapshot(freeLimits(config));
  try {
    const { data, error } = await db.rpc("get_my_entitlement_state");
    // PostgreSQL `returns table` RPCs are represented by Supabase/PostgREST as
    // a one-row array. A scalar is accepted for the narrow test adapter only.
    const source = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
    if (error || !isEstablishedEntitlementSource(source)) return { snapshot: free, established: false };
    return { snapshot: resolveEntitlements(source, config, now), established: true };
  } catch {
    return { snapshot: free, established: false };
  }
}

/**
 * Existing Phase 26 public resolver contract: unavailable data remains Free.
 * `now` is injectable for deterministic server tests; production callers use
 * the current clock by default.
 */
export async function getMyEntitlements(
  db: DbClient,
  config: AiConfig = getAiConfig(),
  now: Date = new Date()
): Promise<EntitlementSnapshot> {
  return (await getMyEntitlementResolution(db, config, now)).snapshot;
}

/**
 * Safe subscription account surface. It does not infer activity or manufacture
 * a billing record — absent, malformed or inaccessible rows remain null.
 */
export async function getMySubscriptionSummary(db: DbClient): Promise<SubscriptionSummary | null> {
  try {
    const { data, error } = await db
      .from("my_subscription_status")
      .select("plan, billing_interval, status, starts_at, ends_at, cancelled_at, cancel_at_period_end")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data || !isPlan(data.plan) || !isSubscriptionStatus(data.status)) return null;
    const startsAt = validTimestamp(data.starts_at);
    const endsAt = validTimestamp(data.ends_at);
    const billingInterval = data.billing_interval === null || data.billing_interval === "MONTHLY" || data.billing_interval === "SEMESTER" || data.billing_interval === "ANNUAL"
      ? data.billing_interval
      : null;
    if (!startsAt || !endsAt || (data.cancelled_at !== null && validTimestamp(data.cancelled_at) === null) || typeof data.cancel_at_period_end !== "boolean") return null;
    return { plan: data.plan, billingInterval, status: data.status, startsAt, endsAt, cancelledAt: data.cancelled_at, cancelAtPeriodEnd: data.cancel_at_period_end };
  } catch {
    return null;
  }
}
