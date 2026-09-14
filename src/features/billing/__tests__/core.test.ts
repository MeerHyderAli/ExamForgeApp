import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { cancelSubscriptionForUser, createCheckoutForUser, verifyCheckoutForUser, type BillingContext } from "@/features/billing/core";
import type { RazorpayAdapter, RazorpayConfig, RazorpaySubscription } from "@/lib/payments/razorpay";

const userId = "11111111-1111-4111-8111-111111111111";
const sessionId = "22222222-2222-4222-8222-222222222222";
const config: RazorpayConfig = {
  keyId: "rzp_test_public", keySecret: "test-secret", webhookSecret: "webhook-secret",
  mutationToken: "test-only-billing-mutation-token-at-least-32-characters",
  plans: { MONTHLY: "plan_monthly1", SEMESTER: "plan_semester1", ANNUAL: "plan_annual1" }, totalCount: 10,
};
const subscription: RazorpaySubscription = {
  id: "sub_monthly1", planId: "plan_monthly1", status: "created", currentStart: null, currentEnd: null,
  hasScheduledChanges: false, createdAt: 1,
  notes: { examforge_user_id: userId, examforge_checkout_session_id: sessionId },
};

function response(data: unknown) { return Promise.resolve({ data, error: null }); }
function context(rpcRows: Record<string, unknown>, adapter: RazorpayAdapter, calls: Array<{ name: string; args: unknown }>): BillingContext {
  return {
    user: { id: userId, email: "student@example.com" }, config, adapter,
    db: {
      rpc: (name: string, args?: unknown) => { calls.push({ name, args }); return response(rpcRows[name]); },
    } as never,
  };
}

const providerAdapter = (overrides: Partial<RazorpayAdapter> = {}): RazorpayAdapter => ({
  fetchPlan: async () => ({ id: "plan_monthly1", amount: 14900, currency: "INR", period: "monthly", interval: 1 }),
  createSubscription: async () => subscription,
  fetchSubscription: async () => subscription,
  cancelSubscription: async () => ({ ...subscription, status: "active", currentStart: 1, currentEnd: 2, hasScheduledChanges: true }),
  ...overrides,
});

describe("billing server orchestration", () => {
  it("server-selects the offer and rejects extra client claims before provider creation", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const ctx = context({ billing_mutation_token_is_configured: true, billing_claim_checkout: [{ checkout_session_id: sessionId, checkout_state: "CLAIMED", provider_subscription_id: null, subscription_status: null }], billing_set_checkout_plan: true, billing_attach_checkout_subscription: [{ provider_subscription_id: subscription.id, subscription_status: "PAST_DUE" }] }, providerAdapter(), calls);
    const invalid = await createCheckoutForUser(ctx, { billingInterval: "MONTHLY", userId: "attacker", amount: 1, planId: "plan_evil" });
    assert.deepEqual(invalid, { ok: false, code: "validation", message: "Choose a valid Plus billing interval." });
    assert.equal(calls.length, 0);
    const created = await createCheckoutForUser(ctx, { billingInterval: "MONTHLY" });
    assert.equal(created.ok, true);
    if (created.ok) assert.deepEqual(created.checkout, { keyId: config.keyId, checkoutSessionId: sessionId, subscriptionId: subscription.id, billingInterval: "MONTHLY", displayName: "ExamForge Plus", description: "Monthly Plus subscription", prefill: { email: "student@example.com" } });
    assert.deepEqual(calls.map((call) => call.name), ["billing_mutation_token_is_configured", "billing_claim_checkout", "billing_set_checkout_plan", "billing_attach_checkout_subscription"]);
    assert.deepEqual(calls[2]?.args, { p_checkout_session_id: sessionId, p_provider_plan_id: config.plans.MONTHLY });
  });

  it("releases only a new unprepared claim when plan validation fails before Razorpay creation", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let createCalls = 0;
    const adapter = providerAdapter({
      fetchPlan: async () => ({ id: "plan_monthly1", amount: 14900, currency: "INR", period: "monthly", interval: 6 }),
      createSubscription: async () => { createCalls++; return subscription; },
    });
    const ctx = context({
      billing_mutation_token_is_configured: true,
      billing_claim_checkout: [{ checkout_session_id: sessionId, checkout_state: "CLAIMED", provider_subscription_id: null, subscription_status: null }],
      billing_abandon_unprepared_checkout: true,
    }, adapter, calls);
    const result = await createCheckoutForUser(ctx, { billingInterval: "MONTHLY" });
    assert.deepEqual(result, { ok: false, code: "unavailable", message: "We couldn't prepare secure checkout. Please try again." });
    assert.equal(createCalls, 0);
    assert.deepEqual(calls.map((call) => call.name), ["billing_mutation_token_is_configured", "billing_claim_checkout", "billing_abandon_unprepared_checkout"]);
    assert.deepEqual(calls.at(-1)?.args, { p_checkout_session_id: sessionId });
  });

  it("does not create another provider subscription when a local checkout is already being created", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let createCalls = 0;
    const adapter = providerAdapter({ createSubscription: async () => { createCalls++; return subscription; } });
    const ctx = context({ billing_mutation_token_is_configured: true, billing_claim_checkout: [{ checkout_session_id: sessionId, checkout_state: "CREATING", provider_subscription_id: null, subscription_status: null }] }, adapter, calls);
    const result = await createCheckoutForUser(ctx, { billingInterval: "MONTHLY" });
    assert.equal(result.ok, false);
    assert.equal(result.code, "pending");
    assert.equal(createCalls, 0);
  });

  it("reconciles an existing pending/renewal subscription instead of opening or creating another Checkout", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let createCalls = 0;
    const activeProvider = { ...subscription, status: "active", currentStart: 1, currentEnd: 2 };
    const adapter = providerAdapter({ fetchSubscription: async () => activeProvider, createSubscription: async () => { createCalls++; return subscription; } });
    const ctx = context({ billing_mutation_token_is_configured: true, billing_claim_checkout: [{ checkout_session_id: sessionId, checkout_state: "EXISTING", provider_subscription_id: subscription.id, subscription_status: "PAST_DUE" }], billing_get_checkout_subscription: [{ provider_subscription_id: subscription.id, provider_plan_id: subscription.planId, billing_interval: "MONTHLY", subscription_status: "PAST_DUE" }], billing_apply_razorpay_event: "APPLIED" }, adapter, calls);
    const result = await createCheckoutForUser(ctx, { billingInterval: "MONTHLY" });
    assert.deepEqual(result, { ok: false, code: "pending", message: "Your existing subscription was synchronized. Refresh to view its verified status." });
    assert.equal(createCalls, 0);
    assert.deepEqual(calls.map((call) => call.name), ["billing_mutation_token_is_configured", "billing_claim_checkout", "billing_get_checkout_subscription", "billing_apply_razorpay_event"]);
  });

  it("requires server-retained subscription ID and valid checkout signature before fetching or applying a lifecycle event", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let fetchCalls = 0;
    const adapter = providerAdapter({ fetchSubscription: async () => { fetchCalls++; return subscription; } });
    const rows = { billing_mutation_token_is_configured: true, billing_get_checkout_subscription: [{ provider_subscription_id: subscription.id, provider_plan_id: subscription.planId, billing_interval: "MONTHLY", subscription_status: "PAST_DUE" }], billing_apply_razorpay_event: "APPLIED" };
    const ctx = context(rows, adapter, calls);
    const invalid = await verifyCheckoutForUser(ctx, { checkoutSessionId: sessionId, razorpay_payment_id: "pay_abc123", razorpay_subscription_id: "sub_forged", razorpay_signature: "0".repeat(64) });
    assert.equal(invalid.ok, false);
    assert.equal(fetchCalls, 0);
    const paymentId = "pay_abc123";
    const signature = createHmac("sha256", config.keySecret).update(`${paymentId}|${subscription.id}`).digest("hex");
    const verified = await verifyCheckoutForUser(ctx, { checkoutSessionId: sessionId, razorpay_payment_id: paymentId, razorpay_subscription_id: subscription.id, razorpay_signature: signature });
    assert.deepEqual(verified, { ok: true, status: "PENDING", message: "Payment was verified. We are waiting for Razorpay to activate the subscription." });
    assert.equal(fetchCalls, 1);
    assert.equal(calls.at(-1)?.name, "billing_apply_razorpay_event");
  });

  it("resolves cancellation ownership from the server and refuses mismatched provider notes before cancellation", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let cancelCalls = 0;
    const local = { billing_mutation_token_is_configured: true, billing_get_manageable_subscription: [{ provider_subscription_id: subscription.id, provider_plan_id: subscription.planId, billing_interval: "MONTHLY", subscription_status: "ACTIVE" }], billing_apply_razorpay_event: "APPLIED" };
    const mismatched = providerAdapter({ fetchSubscription: async () => ({ ...subscription, notes: { ...subscription.notes, examforge_user_id: "33333333-3333-4333-8333-333333333333" } }), cancelSubscription: async () => { cancelCalls++; return subscription; } });
    const refused = await cancelSubscriptionForUser(context(local, mismatched, calls), null);
    assert.deepEqual(refused, { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." });
    assert.equal(cancelCalls, 0);
    const scheduled = await cancelSubscriptionForUser(context(local, providerAdapter({ cancelSubscription: async () => { cancelCalls++; return { ...subscription, status: "active", currentStart: 1, currentEnd: 2, hasScheduledChanges: true }; } }), calls), null);
    assert.equal(scheduled.ok, true);
    assert.equal(cancelCalls, 1);
    assert.equal(calls.at(-1)?.name, "billing_apply_razorpay_event");
  });
});
