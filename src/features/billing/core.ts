import "server-only";

import {
  abandonUnpreparedBillingCheckout,
  applyRazorpayProviderEvent,
  attachBillingCheckoutSubscription,
  claimBillingCheckout,
  getOwnedCheckoutSubscription,
  getOwnedManageableSubscription,
  isBillingMutationConfigured,
  setBillingCheckoutPlan,
} from "@/lib/data/billing";
import { getPlanOffers, hasCompleteValidPlanOffers, type BillingInterval, type PlanOffer } from "@/lib/entitlements/pricing";
import {
  configuredPlanFor,
  createRazorpayAdapter,
  getRazorpayConfig,
  normalizeRazorpayStatus,
  razorpayEventBody,
  validateRazorpayPlan,
  verifyCheckoutSignature,
  type RazorpayAdapter,
  type RazorpayConfig,
  type RazorpaySubscription,
} from "@/lib/payments/razorpay";
import type { DbClient } from "@/lib/data/types";
import type { SubscriptionSummary } from "@/types";

import { createCheckoutSchema, verifyCheckoutSchema } from "./schemas";

const BILLING_UNAVAILABLE = "Plus billing is not configured yet. Please try again later.";
const CHECKOUT_UNAVAILABLE = "We couldn't prepare secure checkout. Please try again.";
const VERIFICATION_FAILED = "We couldn't verify this payment. Your plan has not changed.";
const CANCELLATION_FAILED = "We couldn't update your cancellation. Please try again.";

export interface BillingContext {
  user: { id: string; email?: string | null };
  db: DbClient;
  adapter?: RazorpayAdapter;
  config?: RazorpayConfig | null;
  offers?: readonly PlanOffer[];
}

export type CheckoutInfo = {
  keyId: string;
  checkoutSessionId: string;
  subscriptionId: string;
  billingInterval: BillingInterval;
  displayName: string;
  description: string;
  prefill: { email: string | undefined };
};

export type CreateCheckoutResult =
  | { ok: true; checkout: CheckoutInfo }
  | { ok: false; code: "validation" | "unavailable" | "already_subscribed" | "pending"; message: string };

export type VerifyCheckoutResult =
  | { ok: true; status: "ACTIVE" | "PENDING"; message: string }
  | { ok: false; code: "validation" | "verification_failed" | "unavailable"; message: string };

export type CancelSubscriptionResult =
  | { ok: true; alreadyCancelled?: boolean; message: string }
  | { ok: false; code: "unavailable" | "not_found"; message: string };

function dependencies(ctx: BillingContext): { config: RazorpayConfig; adapter: RazorpayAdapter; offers: readonly PlanOffer[] } | null {
  const config = ctx.config === undefined ? getRazorpayConfig() : ctx.config;
  const offers = ctx.offers ?? getPlanOffers();
  if (!config || !hasCompleteValidPlanOffers(offers)) return null;
  return { config, adapter: ctx.adapter ?? createRazorpayAdapter(config), offers };
}

function selectedOffer(offers: readonly PlanOffer[], interval: BillingInterval): PlanOffer | null {
  const offer = offers.find((candidate) => candidate.plan === "PLUS" && candidate.interval === interval) ?? null;
  return offer?.amountInr === null ? null : offer;
}

function ownershipMatches(subscription: RazorpaySubscription, userId: string, checkoutSessionId: string, providerPlanId: string): boolean {
  return subscription.planId === providerPlanId &&
    subscription.notes.examforge_user_id === userId &&
    subscription.notes.examforge_checkout_session_id === checkoutSessionId;
}

function checkoutInfo(input: { config: RazorpayConfig; sessionId: string; subscriptionId: string; interval: BillingInterval; email?: string | null }): CheckoutInfo {
  return {
    keyId: input.config.keyId,
    checkoutSessionId: input.sessionId,
    subscriptionId: input.subscriptionId,
    billingInterval: input.interval,
    displayName: "ExamForge Plus",
    description: `${input.interval[0]}${input.interval.slice(1).toLowerCase()} Plus subscription`,
    prefill: { email: input.email ?? undefined },
  };
}

async function readyForVerifiedWrites(db: DbClient): Promise<boolean> {
  return isBillingMutationConfigured(db).catch(() => false);
}

/**
 * Authenticated server flow: claim → server-selected offer → provider plan
 * validation → provider subscription → local non-entitling record. No client
 * amount, user ID, Razorpay plan ID, or local status is accepted.
 */
export async function createCheckoutForUser(ctx: BillingContext, raw: unknown): Promise<CreateCheckoutResult> {
  const parsed = createCheckoutSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "validation", message: "Choose a valid Plus billing interval." };
  const deps = dependencies(ctx);
  if (!deps || !(await readyForVerifiedWrites(ctx.db))) return { ok: false, code: "unavailable", message: BILLING_UNAVAILABLE };

  let createdSessionId: string | null = null;
  let providerCreationAttempted = false;
  try {
    const claim = await claimBillingCheckout(ctx.db, parsed.data.billingInterval);
    if (claim.state === "CREATING") return { ok: false, code: "pending", message: "Your checkout is being prepared. Please wait a moment and try again." };
    if (claim.state === "EXISTING") {
      if (!claim.providerSubscriptionId) return { ok: false, code: "pending", message: "Your existing subscription is still being prepared. Please wait for its verified status." };
      const owned = await getOwnedCheckoutSubscription(ctx.db, claim.checkoutSessionId);
      if (!owned) return { ok: false, code: "already_subscribed", message: "You already have a Plus subscription in progress or active." };
      if (owned.subscriptionStatus === "ACTIVE" || owned.subscriptionStatus === "TRIALING") {
        return { ok: false, code: "already_subscribed", message: "Plus is already active for this account. Manage your subscription below." };
      }
      const provider = await deps.adapter.fetchSubscription(owned.providerSubscriptionId);
      if (!ownershipMatches(provider, ctx.user.id, claim.checkoutSessionId, owned.providerPlanId)) return { ok: false, code: "unavailable", message: CHECKOUT_UNAVAILABLE };
      // Only an un-authenticated `created` subscription may reopen the same
      // initial Checkout. Pending/halted/active renewal states must progress
      // through verified provider lifecycle synchronization, never Checkout.
      if (provider.status !== "created") {
        const reconciliationId = `reconcile:${provider.id}:${provider.status}:${provider.currentStart ?? "none"}:${provider.currentEnd ?? "none"}`;
        await applyRazorpayProviderEvent(ctx.db, reconciliationId, razorpayEventBody("subscription.updated", provider), deps.config.mutationToken);
        return { ok: false, code: "pending", message: "Your existing subscription was synchronized. Refresh to view its verified status." };
      }
      return { ok: true, checkout: checkoutInfo({ config: deps.config, sessionId: claim.checkoutSessionId, subscriptionId: provider.id, interval: owned.billingInterval, email: ctx.user.email }) };
    }

    // A newly created local claim is safe to clean up only until a provider
    // creation request begins. This avoids an invalid plan or a failed local
    // plan write locking the student out for the claim's full 30-minute TTL,
    // without ever deleting evidence of a possibly-created Razorpay record.
    createdSessionId = claim.checkoutSessionId;
    const offer = selectedOffer(deps.offers, parsed.data.billingInterval);
    if (!offer) return { ok: false, code: "unavailable", message: BILLING_UNAVAILABLE };
    const providerPlanId = configuredPlanFor(parsed.data.billingInterval, deps.config);
    await validateRazorpayPlan(deps.adapter, offer, providerPlanId);
    await setBillingCheckoutPlan(ctx.db, claim.checkoutSessionId, providerPlanId);
    providerCreationAttempted = true;
    const provider = await deps.adapter.createSubscription({
      planId: providerPlanId,
      totalCount: deps.config.totalCount,
      userId: ctx.user.id,
      checkoutSessionId: claim.checkoutSessionId,
    });
    if (!ownershipMatches(provider, ctx.user.id, claim.checkoutSessionId, providerPlanId)) return { ok: false, code: "unavailable", message: CHECKOUT_UNAVAILABLE };
    await attachBillingCheckoutSubscription(ctx.db, claim.checkoutSessionId, provider.id, provider.planId);
    return { ok: true, checkout: checkoutInfo({ config: deps.config, sessionId: claim.checkoutSessionId, subscriptionId: provider.id, interval: parsed.data.billingInterval, email: ctx.user.email }) };
  } catch {
    if (createdSessionId && !providerCreationAttempted) {
      await abandonUnpreparedBillingCheckout(ctx.db, createdSessionId).catch(() => undefined);
    }
    return { ok: false, code: "unavailable", message: CHECKOUT_UNAVAILABLE };
  }
}

/** Checkout reports are only a candidate. Signature + provider fetch + protected DB lifecycle write are all required. */
export async function verifyCheckoutForUser(ctx: BillingContext, raw: unknown): Promise<VerifyCheckoutResult> {
  const parsed = verifyCheckoutSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "validation", message: VERIFICATION_FAILED };
  const deps = dependencies(ctx);
  if (!deps || !(await readyForVerifiedWrites(ctx.db))) return { ok: false, code: "unavailable", message: BILLING_UNAVAILABLE };

  try {
    const owned = await getOwnedCheckoutSubscription(ctx.db, parsed.data.checkoutSessionId);
    if (!owned || parsed.data.razorpay_subscription_id !== owned.providerSubscriptionId ||
      !verifyCheckoutSignature(parsed.data.razorpay_payment_id, owned.providerSubscriptionId, parsed.data.razorpay_signature, deps.config.keySecret)) {
      return { ok: false, code: "verification_failed", message: VERIFICATION_FAILED };
    }
    const provider = await deps.adapter.fetchSubscription(owned.providerSubscriptionId);
    if (!ownershipMatches(provider, ctx.user.id, parsed.data.checkoutSessionId, owned.providerPlanId)) {
      return { ok: false, code: "verification_failed", message: VERIFICATION_FAILED };
    }
    const eventId = `checkout:${provider.id}:${parsed.data.razorpay_payment_id}`;
    await applyRazorpayProviderEvent(ctx.db, eventId, razorpayEventBody("subscription.checkout_verified", provider), deps.config.mutationToken);
    return normalizeRazorpayStatus(provider.status) === "ACTIVE"
      ? { ok: true, status: "ACTIVE", message: "Payment verified. Plus is active for your current subscription period." }
      : { ok: true, status: "PENDING", message: "Payment was verified. We are waiting for Razorpay to activate the subscription." };
  } catch {
    return { ok: false, code: "unavailable", message: VERIFICATION_FAILED };
  }
}

/** Cancel at the paid period end; ownership is resolved from auth.uid(), never from browser subscription ID. */
export async function cancelSubscriptionForUser(ctx: BillingContext, current: SubscriptionSummary | null): Promise<CancelSubscriptionResult> {
  if (current?.status === "CANCELLED" || current?.status === "EXPIRED") {
    return { ok: true, alreadyCancelled: true, message: "This subscription is already cancelled or ended." };
  }
  const deps = dependencies(ctx);
  if (!deps || !(await readyForVerifiedWrites(ctx.db))) return { ok: false, code: "unavailable", message: BILLING_UNAVAILABLE };
  try {
    const owned = await getOwnedManageableSubscription(ctx.db);
    if (!owned) return { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." };
    const before = await deps.adapter.fetchSubscription(owned.providerSubscriptionId);
    if (before.planId !== owned.providerPlanId || before.notes.examforge_user_id !== ctx.user.id) return { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." };
    const cancelled = await deps.adapter.cancelSubscription(owned.providerSubscriptionId);
    if (cancelled.id !== owned.providerSubscriptionId || cancelled.planId !== owned.providerPlanId || cancelled.notes.examforge_user_id !== ctx.user.id) {
      return { ok: false, code: "unavailable", message: CANCELLATION_FAILED };
    }
    await applyRazorpayProviderEvent(ctx.db, `cancel:${cancelled.id}:${Date.now()}`, razorpayEventBody("subscription.updated", cancelled), deps.config.mutationToken);
    return { ok: true, message: cancelled.status === "cancelled" ? "Your subscription was cancelled. Access follows the verified provider period." : "Cancellation is scheduled for the end of your current billing period." };
  } catch {
    return { ok: false, code: "unavailable", message: CANCELLATION_FAILED };
  }
}
