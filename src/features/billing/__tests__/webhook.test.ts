import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { processRazorpayWebhook, RAZORPAY_WEBHOOK_MAX_BYTES } from "@/features/billing/webhook";
import type { RazorpayConfig } from "@/lib/payments/razorpay";

const config: RazorpayConfig = {
  keyId: "rzp_test_abc123", keySecret: "key-secret", webhookSecret: "webhook-secret",
  mutationToken: "a-secure-test-mutation-token-with-more-than-32-characters",
  plans: { MONTHLY: "plan_monthly1", SEMESTER: "plan_semester1", ANNUAL: "plan_annual1" }, totalCount: 10,
};
const raw = '{"event":"subscription.activated","payload":{"subscription":{"entity":{"id":"sub_abc123"}}}}';
const signature = createHmac("sha256", config.webhookSecret).update(raw).digest("hex");

describe("Razorpay webhook boundary", () => {
  it("passes the exact signed raw body to the idempotent lifecycle writer", async () => {
    const calls: unknown[] = [];
    const result = await processRazorpayWebhook({ rawBody: raw, signature, eventId: "event_1" }, {
      config,
      apply: async (...args) => { calls.push(args); return "APPLIED"; },
    });
    assert.deepEqual(result, { status: 200, body: { ok: true, outcome: "APPLIED" } });
    assert.deepEqual(calls, [["event_1", raw, config.mutationToken]]);
  });

  it("rejects missing, invalid and altered webhook signatures before any DB mutation", async () => {
    let called = false;
    const deps = { config, apply: async () => { called = true; return "APPLIED" as const; } };
    for (const input of [
      { rawBody: raw, signature: null, eventId: "event_1" },
      { rawBody: raw, signature: "0".repeat(64), eventId: "event_1" },
      { rawBody: `${raw} `, signature, eventId: "event_1" },
      { rawBody: raw, signature, eventId: null },
    ]) {
      const result = await processRazorpayWebhook(input, deps);
      assert.equal(result.status, 401);
    }
    assert.equal(called, false);
  });

  it("returns a fast accepted response for duplicate, unknown and stale provider events", async () => {
    for (const outcome of ["DUPLICATE", "IGNORED", "STALE"] as const) {
      const result = await processRazorpayWebhook({ rawBody: raw, signature, eventId: `event_${outcome}` }, { config, apply: async () => outcome });
      assert.deepEqual(result, { status: 200, body: { ok: true, outcome } });
    }
  });

  it("rejects an oversized payload before it is verified or persisted (Phase 46)", async () => {
    let called = false;
    const oversized = `{"pad":"${"x".repeat(RAZORPAY_WEBHOOK_MAX_BYTES)}"}`;
    const result = await processRazorpayWebhook(
      { rawBody: oversized, signature: createHmac("sha256", config.webhookSecret).update(oversized).digest("hex"), eventId: "event_big" },
      { config, apply: async () => { called = true; return "APPLIED" as const; } }
    );
    assert.deepEqual(result, { status: 413, body: { ok: false } });
    assert.equal(called, false);
    // A normal event of the same shape is still accepted.
    const ok = await processRazorpayWebhook({ rawBody: raw, signature, eventId: "event_small" }, { config, apply: async () => "APPLIED" });
    assert.equal(ok.status, 200);
  });

  it("fails safely for missing billing setup or a persistence failure", async () => {
    const unavailable = await processRazorpayWebhook({ rawBody: raw, signature, eventId: "event_1" }, { config: null, apply: async () => "APPLIED" });
    assert.equal(unavailable.status, 503);
    const failed = await processRazorpayWebhook({ rawBody: raw, signature, eventId: "event_1" }, { config, apply: async () => { throw new Error("db"); } });
    assert.equal(failed.status, 500);
  });
});
