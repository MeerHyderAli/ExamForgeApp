import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { cancelSubscriptionForUser, createCheckoutForUser, verifyCheckoutForUser, type BillingContext } from "@/features/billing/core";
import { RazorpayApiError, type RazorpayAdapter, type RazorpayConfig, type RazorpaySubscription } from "@/lib/payments/razorpay";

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

describe("subscription cancellation (Razorpay end-of-cycle)", () => {
  const manageableRows = (status = "ACTIVE") => ({
    billing_mutation_token_is_configured: true,
    billing_get_manageable_subscription: [{ provider_subscription_id: subscription.id, provider_plan_id: subscription.planId, billing_interval: "MONTHLY", subscription_status: status }],
    billing_apply_razorpay_event: "APPLIED",
  });

  // A subscription with a running billing cycle (Plus is entitled). Only this
  // state supports Razorpay cycle-end cancellation.
  const activeSub: RazorpaySubscription = { ...subscription, status: "active", currentStart: 1, currentEnd: 2 };
  // Adapter whose fetch returns an ACTIVE subscription so the core selects
  // cycle-end cancellation, and whose cancel echoes the scheduled result.
  const activeAdapter = (overrides: Partial<RazorpayAdapter> = {}): RazorpayAdapter => providerAdapter({
    fetchSubscription: async () => activeSub,
    cancelSubscription: async () => ({ ...activeSub, hasScheduledChanges: true }),
    ...overrides,
  });

  function cancelContext(rpcRows: Record<string, unknown>, adapter: RazorpayAdapter, options: {
    calls?: Array<{ name: string; args: unknown }>;
    logs?: Array<{ event: string; details?: Record<string, unknown> }>;
    user?: { id: string; email?: string | null };
  } = {}): BillingContext {
    const calls = options.calls ?? [];
    return {
      user: options.user ?? { id: userId, email: "student@example.com" },
      config,
      adapter,
      log: (event, details) => options.logs?.push({ event, details }),
      db: { rpc: (name: string, args?: unknown) => { calls.push({ name, args }); return response(rpcRows[name]); } } as never,
    };
  }

  // 1. Owner triggers a clean end-of-cycle cancellation on an ACTIVE subscription.
  it("cancels at cycle end for the owner and applies the verified lifecycle event", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let cancelledId: string | null = null;
    let cancelAtCycleEnd: boolean | null = null;
    const adapter = activeAdapter({ cancelSubscription: async (id, flag) => { cancelledId = id; cancelAtCycleEnd = flag; return { ...activeSub, hasScheduledChanges: true }; } });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { calls }), null);
    assert.deepEqual(result, { ok: true, message: "Cancellation is scheduled for the end of your current billing period." });
    assert.equal(cancelledId, subscription.id);
    assert.equal(cancelAtCycleEnd, true, "ACTIVE subscription is cancelled at cycle end");
    assert.equal(calls.at(-1)?.name, "billing_apply_razorpay_event");
  });

  // 1b. THE BUG: a non-active cancellable subscription (created/authenticated/
  // pending/halted) has no running billing cycle, so Razorpay rejects
  // cancel_at_cycle_end:true (HTTP 400). It must be cancelled IMMEDIATELY. These
  // states never grant Plus, so no paid access is lost.
  it("cancels immediately (not at cycle end) when the subscription has no running billing cycle", async () => {
    for (const providerStatus of ["created", "authenticated", "pending", "halted"]) {
      let cancelAtCycleEnd: boolean | null = null;
      const adapter = providerAdapter({
        fetchSubscription: async () => ({ ...subscription, status: providerStatus }),
        cancelSubscription: async (_id, flag) => { cancelAtCycleEnd = flag; return { ...subscription, status: "cancelled" }; },
      });
      const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter), null);
      assert.equal(result.ok, true, `${providerStatus} cancels`);
      assert.equal(cancelAtCycleEnd, false, `${providerStatus} is cancelled immediately`);
    }
  });

  // 2. Unauthenticated requests never reach cancellation (guarded by the action layer).
  it("reports the config category and never touches the provider when billing is unconfigured", async () => {
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    let cancelCalls = 0;
    const adapter = providerAdapter({ cancelSubscription: async () => { cancelCalls++; return subscription; } });
    const ctx: BillingContext = { user: { id: userId }, config: null, adapter, log: (event, details) => logs.push({ event, details }), db: { rpc: () => response(true) } as never };
    const result = await cancelSubscriptionForUser(ctx, null);
    assert.deepEqual(result, { ok: false, code: "unavailable", message: "Plus billing is not configured yet. Please try again later." });
    assert.equal(cancelCalls, 0);
    assert.equal(logs.at(-1)?.details?.category, "config_missing");
  });

  // 3. A non-owner (provider notes mismatch) is refused before any cancel call.
  it("refuses to cancel when provider notes do not match the authenticated user", async () => {
    let cancelCalls = 0;
    const adapter = providerAdapter({
      fetchSubscription: async () => ({ ...subscription, notes: { ...subscription.notes, examforge_user_id: "33333333-3333-4333-8333-333333333333" } }),
      cancelSubscription: async () => { cancelCalls++; return subscription; },
    });
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { logs }), null);
    assert.deepEqual(result, { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." });
    assert.equal(cancelCalls, 0);
    assert.equal(logs.at(-1)?.details?.category, "ownership_mismatch");
  });

  // 4. No manageable subscription record — safe not_found, no provider call.
  it("returns not_found safely when no manageable subscription exists", async () => {
    let fetchCalls = 0;
    const adapter = providerAdapter({ fetchSubscription: async () => { fetchCalls++; return subscription; } });
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const rows = { billing_mutation_token_is_configured: true, billing_get_manageable_subscription: [] };
    const result = await cancelSubscriptionForUser(cancelContext(rows, adapter, { logs }), null);
    assert.deepEqual(result, { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." });
    assert.equal(fetchCalls, 0);
    assert.equal(logs.at(-1)?.details?.category, "subscription_missing");
  });

  // 5. Provider authentication failure (401) → provider_auth, generic user message, no local write.
  it("maps a provider auth failure to provider_auth with a generic message and no local write", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const adapter = providerAdapter({ cancelSubscription: async () => { throw new RazorpayApiError(401, "Authentication failed", "BAD_REQUEST_ERROR"); } });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { calls, logs }), null);
    assert.deepEqual(result, { ok: false, code: "unavailable", message: "We couldn't cancel the subscription right now. Please try again." });
    assert.equal(logs.at(-1)?.details?.category, "provider_auth");
    assert.equal(logs.at(-1)?.details?.status, 401);
    assert.equal(calls.some((c) => c.name === "billing_apply_razorpay_event"), false);
  });

  // 6. Provider not-found (404) → provider_not_found.
  it("maps a provider 404 to provider_not_found", async () => {
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const adapter = providerAdapter({ cancelSubscription: async () => { throw new RazorpayApiError(404, "not found"); } });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { logs }), null);
    assert.deepEqual(result, { ok: false, code: "not_found", message: "No manageable Plus subscription was found for this account." });
    assert.equal(logs.at(-1)?.details?.category, "provider_not_found");
  });

  // 7. Generic provider validation/error (400) → provider_error.
  it("maps a provider validation error to provider_error", async () => {
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const adapter = providerAdapter({ cancelSubscription: async () => { throw new RazorpayApiError(400, "cannot cancel", "BAD_REQUEST_ERROR"); } });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { logs }), null);
    assert.deepEqual(result, { ok: false, code: "unavailable", message: "We couldn't cancel the subscription right now. Please try again." });
    assert.equal(logs.at(-1)?.details?.category, "provider_error");
    assert.equal(logs.at(-1)?.details?.providerCode, "BAD_REQUEST_ERROR");
  });

  // 8. Successful cancel writes local state via the token-protected event writer.
  it("updates local state through the mutation-token event writer on success", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const adapter = activeAdapter();
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { calls }), null);
    assert.equal(result.ok, true);
    const applied = calls.find((c) => c.name === "billing_apply_razorpay_event");
    assert.ok(applied);
    assert.equal((applied?.args as { p_mutation_token: string }).p_mutation_token, config.mutationToken);
  });

  // 9. Provider cancels but the local DB write fails → distinct local_write_failed, never a false success.
  it("does not report success when the local write fails after a provider cancel", async () => {
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    let cancelCalls = 0;
    const adapter = activeAdapter({ cancelSubscription: async () => { cancelCalls++; return { ...activeSub, hasScheduledChanges: true }; } });
    const rows = { billing_mutation_token_is_configured: true, billing_get_manageable_subscription: [{ provider_subscription_id: subscription.id, provider_plan_id: subscription.planId, billing_interval: "MONTHLY", subscription_status: "ACTIVE" }], billing_apply_razorpay_event: "unexpected" };
    const ctx: BillingContext = { user: { id: userId }, config, adapter, log: (event, details) => logs.push({ event, details }), db: { rpc: (name: string) => name === "billing_apply_razorpay_event" ? Promise.resolve({ data: null, error: { message: "db down" } }) : response((rows as Record<string, unknown>)[name]) } as never };
    const result = await cancelSubscriptionForUser(ctx, null);
    assert.deepEqual(result, { ok: false, code: "unavailable", message: "We couldn't cancel the subscription right now. Please try again." });
    assert.equal(cancelCalls, 1);
    assert.equal(logs.at(-1)?.details?.category, "local_write_failed");
  });

  // 10. Plus persists through the paid period: cancel schedules end-of-cycle, provider stays active.
  it("keeps the provider active (Plus persists) when cancellation is only scheduled", async () => {
    const adapter = activeAdapter();
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter), null);
    assert.deepEqual(result, { ok: true, message: "Cancellation is scheduled for the end of your current billing period." });
  });

  // 11. Repeated cancel is idempotent: already-scheduled provider state re-syncs, no second cancel.
  it("handles an already-scheduled cancellation idempotently without re-cancelling", async () => {
    let cancelCalls = 0;
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const adapter = providerAdapter({
      fetchSubscription: async () => ({ ...subscription, status: "active", currentStart: 1, currentEnd: 2, hasScheduledChanges: true }),
      cancelSubscription: async () => { cancelCalls++; return subscription; },
    });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { logs }), null);
    assert.equal(result.ok, true);
    assert.equal(cancelCalls, 0);
    assert.equal(logs.at(-1)?.event, "cancel.idempotent");
  });

  // 12. End-to-end body check against the real adapter: an ACTIVE subscription
  // sends cancel_at_cycle_end:true; a non-active one sends false (the fix for the
  // observed HTTP 400 "no billing cycle" rejection).
  it("sends cancel_at_cycle_end true only for an active subscription, false otherwise", async () => {
    const { createRazorpayAdapter } = await import("@/lib/payments/razorpay");
    async function bodyFor(fetchedStatus: string): Promise<unknown> {
      const bodies: unknown[] = [];
      const request = async (url: string, init?: RequestInit) => {
        if (url.includes("/cancel")) bodies.push(JSON.parse(String(init?.body)));
        const base = { id: subscription.id, plan_id: subscription.planId, notes: subscription.notes };
        const body = url.includes("/cancel")
          ? { ...base, status: "cancelled" }
          : { ...base, status: fetchedStatus, current_start: 1, current_end: 2 };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      };
      const liveAdapter = createRazorpayAdapter(config, request as typeof fetch);
      const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), liveAdapter), null);
      assert.equal(result.ok, true);
      return bodies[0];
    }
    assert.deepEqual(await bodyFor("active"), { cancel_at_cycle_end: true });
    assert.deepEqual(await bodyFor("authenticated"), { cancel_at_cycle_end: false });
  });

  // 13. Secrets never appear in the result or in diagnostics.
  it("never returns or logs the key secret, webhook secret or mutation token", async () => {
    const logs: Array<{ event: string; details?: Record<string, unknown> }> = [];
    const adapter = providerAdapter({ cancelSubscription: async () => { throw new RazorpayApiError(401, `secret ${config.keySecret}`, "BAD_REQUEST_ERROR"); } });
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter, { logs }), null);
    const serialized = JSON.stringify(result) + JSON.stringify(logs);
    for (const secret of [config.keySecret, config.webhookSecret, config.mutationToken]) {
      assert.equal(serialized.includes(secret), false, `leaked ${secret}`);
    }
  });

  // 14. Already cancelled/expired summary short-circuits as idempotent success.
  it("treats an already cancelled subscription summary as idempotent success", async () => {
    let fetchCalls = 0;
    const adapter = providerAdapter({ fetchSubscription: async () => { fetchCalls++; return subscription; } });
    const summary = { plan: "PLUS", billingInterval: "MONTHLY", status: "CANCELLED", startsAt: "2026-01-01T00:00:00.000Z", endsAt: "2026-02-01T00:00:00.000Z", cancelledAt: "2026-01-15T00:00:00.000Z", cancelAtPeriodEnd: true } as const;
    const result = await cancelSubscriptionForUser(cancelContext(manageableRows(), adapter), summary);
    assert.deepEqual(result, { ok: true, alreadyCancelled: true, message: "This subscription is already cancelled or ended." });
    assert.equal(fetchCalls, 0);
  });
});
