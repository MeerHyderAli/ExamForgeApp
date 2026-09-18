import "server-only";

import type { BillingInterval, CheckoutState } from "@/types/billing";

import { DataError, type DbClient } from "./types";

export interface CheckoutClaim {
  checkoutSessionId: string;
  state: CheckoutState;
  providerSubscriptionId: string | null;
  subscriptionStatus: string | null;
}

export interface CheckoutSubscription {
  providerSubscriptionId: string;
  providerPlanId: string;
  billingInterval: BillingInterval;
  subscriptionStatus: string;
}

function first<T>(data: T | readonly T[] | null): T | null {
  return Array.isArray(data) ? data[0] ?? null : data as T | null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** A user-owned, non-entitling claim prevents concurrent external checkout creation. */
export async function claimBillingCheckout(db: DbClient, interval: BillingInterval): Promise<CheckoutClaim> {
  const { data, error } = await db.rpc("billing_claim_checkout", { p_billing_interval: interval });
  if (error) throw new DataError(error.message, error.code);
  const row = first(data);
  if (!row || typeof row !== "object") throw new DataError("Checkout claim did not return a session.");
  const raw = row as Record<string, unknown>;
  const sessionId = stringOrNull(raw.checkout_session_id);
  const state = raw.checkout_state;
  if (!sessionId || (state !== "CLAIMED" && state !== "CREATING" && state !== "READY" && state !== "EXISTING")) throw new DataError("Checkout claim was malformed.");
  return {
    checkoutSessionId: sessionId,
    state,
    providerSubscriptionId: stringOrNull(raw.provider_subscription_id),
    subscriptionStatus: stringOrNull(raw.subscription_status),
  };
}

/**
 * Removes a transient local claim only before any Razorpay subscription request
 * was attempted. It is an availability cleanup, not a cancellation or a
 * lifecycle write, and cannot affect an existing provider subscription.
 */
export async function abandonUnpreparedBillingCheckout(db: DbClient, checkoutSessionId: string): Promise<void> {
  const { error } = await db.rpc("billing_abandon_unprepared_checkout", { p_checkout_session_id: checkoutSessionId });
  if (error) throw new DataError(error.message, error.code);
}

export async function setBillingCheckoutPlan(db: DbClient, checkoutSessionId: string, providerPlanId: string): Promise<void> {
  const { data, error } = await db.rpc("billing_set_checkout_plan", { p_checkout_session_id: checkoutSessionId, p_provider_plan_id: providerPlanId });
  if (error || data !== true) throw new DataError(error?.message ?? "Unable to prepare the selected billing offer.", error?.code);
}

export async function attachBillingCheckoutSubscription(db: DbClient, checkoutSessionId: string, providerSubscriptionId: string, providerPlanId: string): Promise<void> {
  const { data, error } = await db.rpc("billing_attach_checkout_subscription", {
    p_checkout_session_id: checkoutSessionId,
    p_provider_subscription_id: providerSubscriptionId,
    p_provider_plan_id: providerPlanId,
  });
  if (error || !first(data)) throw new DataError(error?.message ?? "Unable to prepare subscription checkout.", error?.code);
}

/** Returns a provider ID only to a server action operating for the owner. */
export async function getOwnedCheckoutSubscription(db: DbClient, checkoutSessionId: string): Promise<CheckoutSubscription | null> {
  const { data, error } = await db.rpc("billing_get_checkout_subscription", { p_checkout_session_id: checkoutSessionId });
  if (error) throw new DataError(error.message, error.code);
  const row = first(data);
  if (!row || typeof row !== "object") return null;
  const raw = row as Record<string, unknown>;
  const interval = raw.billing_interval;
  if (typeof raw.provider_subscription_id !== "string" || typeof raw.provider_plan_id !== "string" ||
    (interval !== "MONTHLY" && interval !== "SEMESTER" && interval !== "ANNUAL") || typeof raw.subscription_status !== "string") return null;
  return { providerSubscriptionId: raw.provider_subscription_id, providerPlanId: raw.provider_plan_id, billingInterval: interval, subscriptionStatus: raw.subscription_status };
}

export async function getOwnedManageableSubscription(db: DbClient): Promise<CheckoutSubscription | null> {
  const { data, error } = await db.rpc("billing_get_manageable_subscription");
  if (error) throw new DataError(error.message, error.code);
  const row = first(data);
  if (!row || typeof row !== "object") return null;
  const raw = row as Record<string, unknown>;
  const interval = raw.billing_interval;
  if (typeof raw.provider_subscription_id !== "string" || typeof raw.provider_plan_id !== "string" ||
    (interval !== "MONTHLY" && interval !== "SEMESTER" && interval !== "ANNUAL") || typeof raw.subscription_status !== "string") return null;
  return { providerSubscriptionId: raw.provider_subscription_id, providerPlanId: raw.provider_plan_id, billingInterval: interval, subscriptionStatus: raw.subscription_status };
}

export async function isBillingMutationConfigured(db: DbClient): Promise<boolean> {
  const { data, error } = await db.rpc("billing_mutation_token_is_configured");
  if (error || typeof data !== "boolean") return false;
  return data;
}

/** Calls the token-protected, idempotent provider-event writer; never expose token to the browser. */
export async function applyRazorpayProviderEvent(db: DbClient, eventId: string, rawBody: string, mutationToken: string): Promise<"APPLIED" | "DUPLICATE" | "IGNORED" | "STALE"> {
  const { data, error } = await db.rpc("billing_apply_razorpay_event", {
    p_provider_event_id: eventId,
    p_raw_body: rawBody,
    p_mutation_token: mutationToken,
  });
  if (error || (data !== "APPLIED" && data !== "DUPLICATE" && data !== "IGNORED" && data !== "STALE")) {
    throw new DataError(error?.message ?? "Unable to synchronize the billing event.", error?.code);
  }
  return data;
}

export interface AdminBillingSubscription {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  plan: string;
  billing_interval: string | null;
  provider: string;
  provider_subscription_id: string;
  provider_plan_id: string | null;
  status: string;
  provider_status: string | null;
  starts_at: string;
  ends_at: string;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  checkout_verified_at: string | null;
  last_provider_event_id: string | null;
  last_provider_event_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Admin-only DB view applies public.is_admin() independently of route UI. */
export async function listAdminBillingSubscriptions(db: DbClient): Promise<readonly AdminBillingSubscription[]> {
  const { data, error } = await db.from("admin_billing_subscriptions").select("*").order("updated_at", { ascending: false }).limit(100);
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []) as AdminBillingSubscription[];
}
