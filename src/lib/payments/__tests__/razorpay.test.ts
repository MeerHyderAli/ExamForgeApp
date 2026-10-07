import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { getPlanOffers } from "@/lib/entitlements/pricing";
import {
  createRazorpayAdapter,
  RAZORPAY_REQUEST_TIMEOUT_MS,
  expectedRazorpayPlanCadence,
  getRazorpayConfig,
  normalizeRazorpayStatus,
  validateRazorpayPlan,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  type RazorpayAdapter,
  type RazorpayConfig,
} from "@/lib/payments/razorpay";

const config: RazorpayConfig = {
  keyId: "rzp_test_abc123",
  keySecret: "test_key_secret",
  webhookSecret: "test_webhook_secret",
  mutationToken: "a-secure-test-mutation-token-with-more-than-32-characters",
  plans: { MONTHLY: "plan_monthly1", SEMESTER: "plan_semester1", ANNUAL: "plan_annual1" },
  totalCount: 10,
};
const providerSubscription = {
  id: "sub_abc123",
  plan_id: "plan_monthly1",
  status: "created",
  current_start: null,
  current_end: null,
  has_scheduled_changes: false,
  notes: { examforge_user_id: "11111111-1111-4111-8111-111111111111", examforge_checkout_session_id: "22222222-2222-4222-8222-222222222222" },
  created_at: 1,
};

function hmac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

describe("Razorpay Test Mode adapter", () => {
  it("requires complete Test Mode configuration and never accepts a live key", () => {
    const env = {
      RAZORPAY_KEY_ID: config.keyId, RAZORPAY_KEY_SECRET: config.keySecret, RAZORPAY_WEBHOOK_SECRET: config.webhookSecret,
      EXAMFORGE_BILLING_MUTATION_TOKEN: config.mutationToken,
      RAZORPAY_PLUS_MONTHLY_PLAN_ID: config.plans.MONTHLY, RAZORPAY_PLUS_SEMESTER_PLAN_ID: config.plans.SEMESTER, RAZORPAY_PLUS_ANNUAL_PLAN_ID: config.plans.ANNUAL,
    };
    assert.equal(getRazorpayConfig(env)?.keyId, config.keyId);
    assert.equal(getRazorpayConfig({ ...env, RAZORPAY_KEY_ID: "rzp_live_not_allowed" }), null);
    assert.equal(getRazorpayConfig({ ...env, RAZORPAY_PLUS_MONTHLY_PLAN_ID: undefined }), null);
  });

  it("bounds every provider call with a timeout and maps an aborted call to a safe failure (Phase 46)", async () => {
    const seen: Array<AbortSignal | null | undefined> = [];
    const request = async (_url: string, init?: RequestInit) => {
      seen.push(init?.signal);
      return new Response(JSON.stringify({ id: "plan_monthly1", period: "monthly", interval: 1, item: { amount: 14900, currency: "INR" } }), { status: 200 });
    };
    assert.ok(RAZORPAY_REQUEST_TIMEOUT_MS > 0 && RAZORPAY_REQUEST_TIMEOUT_MS <= 30_000);
    await createRazorpayAdapter(config, request as typeof fetch).fetchPlan(config.plans.MONTHLY);
    assert.ok(seen[0] instanceof AbortSignal, "provider call must carry an abort signal");

    // A hung/aborted provider surfaces as the generic unavailable error: no
    // provider body, no retry, and nothing that could grant entitlement.
    const aborting = async () => { throw Object.assign(new Error("The operation was aborted"), { name: "AbortError" }); };
    await assert.rejects(
      () => createRazorpayAdapter(config, aborting as unknown as typeof fetch).fetchSubscription(providerSubscription.id),
      (error: unknown) => {
        const e = error as { name: string; status: number; message: string };
        assert.equal(e.name, "RazorpayApiError");
        assert.equal(e.status, 0);
        assert.equal(/abort/i.test(e.message), false);
        return true;
      }
    );
  });

  it("creates/fetches/cancels subscriptions with server Basic auth and narrow provider fields", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const request = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = url.endsWith("/plans/plan_monthly1")
        ? { id: "plan_monthly1", period: "monthly", interval: 1, item: { amount: 14900, currency: "INR" } }
        : { ...providerSubscription, status: url.includes("/cancel") ? "active" : "created" };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    };
    const adapter = createRazorpayAdapter(config, request as typeof fetch);
    const plan = await adapter.fetchPlan(config.plans.MONTHLY);
    assert.deepEqual(plan, { id: "plan_monthly1", amount: 14900, currency: "INR", period: "monthly", interval: 1 });
    const created = await adapter.createSubscription({ planId: config.plans.MONTHLY, totalCount: 10, userId: providerSubscription.notes.examforge_user_id, checkoutSessionId: providerSubscription.notes.examforge_checkout_session_id });
    assert.equal(created.id, providerSubscription.id);
    await adapter.fetchSubscription(providerSubscription.id);
    await adapter.cancelSubscription(providerSubscription.id, true);
    assert.match(new Headers(calls[1].init?.headers).get("Authorization") ?? "", /^Basic /);
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), {
      plan_id: "plan_monthly1", total_count: 10, quantity: 1, customer_notify: true,
      notes: providerSubscription.notes,
    });
    // The adapter forwards the caller's cycle-end decision verbatim (no hardcoding).
    assert.deepEqual(JSON.parse(String(calls[3].init?.body)), { cancel_at_cycle_end: true });
    await adapter.cancelSubscription(providerSubscription.id, false);
    assert.deepEqual(JSON.parse(String(calls[4].init?.body)), { cancel_at_cycle_end: false });
  });

  it("verifies checkout and webhook HMACs against their exact expected payloads", () => {
    const checkoutPayload = "pay_abc123|sub_abc123";
    const checkoutSignature = hmac(checkoutPayload, config.keySecret);
    assert.equal(verifyCheckoutSignature("pay_abc123", "sub_abc123", checkoutSignature, config.keySecret), true);
    assert.equal(verifyCheckoutSignature("pay_abc123", "sub_other", checkoutSignature, config.keySecret), false);
    const raw = '{"event":"subscription.activated","n":1}';
    const webhookSignature = hmac(raw, config.webhookSecret);
    assert.equal(verifyWebhookSignature(raw, webhookSignature, config.webhookSecret), true);
    assert.equal(verifyWebhookSignature('{"event":"subscription.activated","n":2}', webhookSignature, config.webhookSecret), false);
    assert.equal(verifyWebhookSignature(raw, null, config.webhookSecret), false);
  });

  it("normalizes only verified active provider status to active and validates provider plan price", async () => {
    assert.equal(normalizeRazorpayStatus("active"), "ACTIVE");
    for (const status of ["created", "authenticated", "pending", "halted", "unknown"]) assert.equal(normalizeRazorpayStatus(status), "PAST_DUE");
    assert.equal(normalizeRazorpayStatus("paused"), "PAUSED");
    assert.equal(normalizeRazorpayStatus("cancelled"), "CANCELLED");
    assert.equal(normalizeRazorpayStatus("completed"), "EXPIRED");
    const offer = getPlanOffers()[0]!;
    const matchingAdapter = { fetchPlan: async () => ({ id: "plan_monthly1", amount: 14900, currency: "INR", period: "monthly" as const, interval: 1 }) } as unknown as RazorpayAdapter;
    const mismatchedAmountAdapter = { fetchPlan: async () => ({ id: "plan_monthly1", amount: 1, currency: "INR", period: "monthly" as const, interval: 1 }) } as unknown as RazorpayAdapter;
    const mismatchedCadenceAdapter = { fetchPlan: async () => ({ id: "plan_monthly1", amount: 14900, currency: "INR", period: "monthly" as const, interval: 6 }) } as unknown as RazorpayAdapter;
    await validateRazorpayPlan(matchingAdapter, offer, "plan_monthly1");
    await assert.rejects(() => validateRazorpayPlan(mismatchedAmountAdapter, offer, "plan_monthly1"));
    await assert.rejects(() => validateRazorpayPlan(mismatchedCadenceAdapter, offer, "plan_monthly1"));
    assert.deepEqual(expectedRazorpayPlanCadence("SEMESTER"), { period: "monthly", interval: 6 });
    assert.deepEqual(expectedRazorpayPlanCadence("ANNUAL"), { period: "yearly", interval: 1 });
  });
});
