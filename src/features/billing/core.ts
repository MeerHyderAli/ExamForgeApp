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
  RazorpayApiError,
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
const CANCELLATION_FAILED = "We couldn't cancel the subscription right now. Please try again.";
const CANCELLATION_NOT_FOUND = "No manageable Plus subscription was found for this account.";

/**
 * Server-side diagnostic categories for a failed cancellation. These identify
 * the real cause for logs and tests; the student always sees a generic,
 * secret-free message. No category ever carries a credential, auth header,
 * mutation token or full provider payload.
 */
export type CancelFailureCategory =
  | "config_missing"
  | "subscription_missing"
  | "provider_subscription_id_missing"
  | "ownership_mismatch"
  | "provider_auth"
  | "provider_not_found"
  | "provider_error"
  | "local_write_failed"
  | "internal";

export interface BillingContext {
  user: { id: string; email?: string | null };
  db: DbClient;
  adapter?: RazorpayAdapter;
  config?: RazorpayConfig | null;
  offers?: readonly PlanOffer[];
  /** Optional server-side diagnostic sink; defaults to console.error. Never receives secrets. */
  log?: (event: string, details?: Record<string, unknown>) => void;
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
  } catch (error) {
    billingLogger(ctx)("checkout.create_failed", { providerCreationAttempted, ...safeFailureDetail(error) });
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
  } catch (error) {
    billingLogger(ctx)("checkout.verify_failed", safeFailureDetail(error));
    return { ok: false, code: "unavailable", message: VERIFICATION_FAILED };
  }
}

/** Typed marker used only inside cancellation to attach a diagnostic category to a controlled failure. */
class CancelFailure extends Error {
  constructor(
    readonly category: CancelFailureCategory,
    readonly resultCode: "unavailable" | "not_found",
    readonly userMessage: string,
    readonly detail: Record<string, unknown> = {}
  ) {
    super(category);
    this.name = "CancelFailure";
  }
}

/** Last 6 characters only — enough to correlate in logs, never the full provider ID. */
function idSuffix(id: string | null | undefined): string {
  return typeof id === "string" && id.length > 0 ? `…${id.slice(-6)}` : "none";
}

function billingLogger(ctx: BillingContext): (event: string, details?: Record<string, unknown>) => void {
  return ctx.log ?? ((event, details) => console.error(`[billing] ${event}`, details ?? {}));
}

/** Sanitized diagnostic for a swallowed provider/DB failure — never secrets or full payloads. */
function safeFailureDetail(error: unknown): Record<string, unknown> {
  if (error instanceof RazorpayApiError) return { kind: "provider", status: error.status, providerCode: error.providerCode };
  return { kind: "internal", error: describeError(error) };
}

/**
 * Cancel at the paid period end; ownership is resolved from auth.uid(), never
 * from a browser-supplied subscription ID. The sequence is strict: authenticate
 * → load and validate the owned subscription → cancel at Razorpay → ONLY THEN
 * write the local lifecycle event. Every failure is mapped to a typed category
 * with secret-free server diagnostics while the student sees a generic message.
 */
export async function cancelSubscriptionForUser(ctx: BillingContext, current: SubscriptionSummary | null): Promise<CancelSubscriptionResult> {
  const log = billingLogger(ctx);
  if (current?.status === "CANCELLED" || current?.status === "EXPIRED") {
    return { ok: true, alreadyCancelled: true, message: "This subscription is already cancelled or ended." };
  }
  const deps = dependencies(ctx);
  if (!deps || !(await readyForVerifiedWrites(ctx.db))) {
    log("cancel.failed", { category: "config_missing" satisfies CancelFailureCategory });
    return { ok: false, code: "unavailable", message: BILLING_UNAVAILABLE };
  }

  try {
    const owned = await getOwnedManageableSubscription(ctx.db).catch((error: unknown) => {
      throw new CancelFailure("subscription_missing", "not_found", CANCELLATION_NOT_FOUND, { error: describeError(error) });
    });
    if (!owned) throw new CancelFailure("subscription_missing", "not_found", CANCELLATION_NOT_FOUND);
    if (!owned.providerSubscriptionId) throw new CancelFailure("provider_subscription_id_missing", "not_found", CANCELLATION_NOT_FOUND);

    // Confirm the server-owned record still maps to a provider subscription that
    // belongs to this user before requesting any mutation at Razorpay.
    const before = await providerCall(() => deps.adapter.fetchSubscription(owned.providerSubscriptionId), owned.providerSubscriptionId);
    if (before.planId !== owned.providerPlanId || before.notes.examforge_user_id !== ctx.user.id) {
      throw new CancelFailure("ownership_mismatch", "not_found", CANCELLATION_NOT_FOUND, { subscription: idSuffix(owned.providerSubscriptionId) });
    }

    // Idempotency: if Razorpay already has an end-of-cycle cancellation
    // scheduled (or the subscription is already cancelled), re-sync local state
    // instead of reporting a generic failure or re-issuing the cancel.
    if (before.status === "cancelled" || before.hasScheduledChanges) {
      await applyLifecycle(ctx, deps, before);
      log("cancel.idempotent", { subscription: idSuffix(before.id), providerStatus: before.status, scheduled: before.hasScheduledChanges });
      return { ok: true, alreadyCancelled: before.status === "cancelled", message: cancellationMessage(before.status) };
    }

    // Razorpay only allows cycle-end cancellation for a subscription with a
    // running billing cycle (status `active`). For created/authenticated/pending/
    // halted — none of which grant Plus — cycle-end is rejected with HTTP 400, so
    // we cancel those immediately. This preserves the "keep paid Plus until the
    // period end" guarantee (only `active` is entitled) while never sending an
    // impossible request that Razorpay turns into a generic failure.
    const cancelAtCycleEnd = before.status === "active";
    const cancelled = await providerCall(() => deps.adapter.cancelSubscription(owned.providerSubscriptionId, cancelAtCycleEnd), owned.providerSubscriptionId);
    if (cancelled.id !== owned.providerSubscriptionId || cancelled.planId !== owned.providerPlanId || cancelled.notes.examforge_user_id !== ctx.user.id) {
      throw new CancelFailure("ownership_mismatch", "unavailable", CANCELLATION_FAILED, { subscription: idSuffix(owned.providerSubscriptionId) });
    }

    // Provider cancellation succeeded. A local write failure here is a distinct,
    // recoverable condition: never report success, and let a retry (or a webhook)
    // reconcile the already-scheduled provider cancellation idempotently.
    await applyLifecycle(ctx, deps, cancelled).catch((error: unknown) => {
      throw new CancelFailure("local_write_failed", "unavailable", CANCELLATION_FAILED, {
        subscription: idSuffix(cancelled.id),
        providerStatus: cancelled.status,
        error: describeError(error),
      });
    });
    log("cancel.succeeded", { subscription: idSuffix(cancelled.id), providerStatus: cancelled.status, scheduled: cancelled.hasScheduledChanges, cancelAtCycleEnd });
    return { ok: true, message: cancellationMessage(cancelled.status) };
  } catch (error) {
    if (error instanceof CancelFailure) {
      log("cancel.failed", { category: error.category, ...error.detail });
      return { ok: false, code: error.resultCode, message: error.userMessage };
    }
    log("cancel.failed", { category: "internal" satisfies CancelFailureCategory, error: describeError(error) });
    return { ok: false, code: "unavailable", message: CANCELLATION_FAILED };
  }
}

/** Wraps an adapter call, translating provider HTTP failures into typed cancellation categories with sanitized diagnostics. */
async function providerCall(op: () => Promise<RazorpaySubscription>, providerSubscriptionId: string): Promise<RazorpaySubscription> {
  try {
    return await op();
  } catch (error) {
    if (error instanceof RazorpayApiError) {
      const detail = { subscription: idSuffix(providerSubscriptionId), status: error.status, providerCode: error.providerCode };
      if (error.status === 401 || error.status === 403) throw new CancelFailure("provider_auth", "unavailable", CANCELLATION_FAILED, detail);
      if (error.status === 404) throw new CancelFailure("provider_not_found", "not_found", CANCELLATION_NOT_FOUND, detail);
      throw new CancelFailure("provider_error", "unavailable", CANCELLATION_FAILED, detail);
    }
    throw error;
  }
}

/** Persists the verified provider snapshot through the token-protected idempotent DB writer. */
async function applyLifecycle(ctx: BillingContext, deps: { config: RazorpayConfig }, subscription: RazorpaySubscription): Promise<void> {
  await applyRazorpayProviderEvent(ctx.db, `cancel:${subscription.id}:${Date.now()}`, razorpayEventBody("subscription.updated", subscription), deps.config.mutationToken);
}

function cancellationMessage(providerStatus: string): string {
  return providerStatus === "cancelled"
    ? "Your subscription was cancelled. Access follows the verified provider period."
    : "Cancellation is scheduled for the end of your current billing period.";
}

/** Secret-free error summary for server logs only. */
function describeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : String(error).slice(0, 200);
}
