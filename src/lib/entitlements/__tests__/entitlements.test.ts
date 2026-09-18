import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getAiConfig } from "@/lib/ai/config";
import { recordAiUsageStatus } from "@/lib/ai/usage";
import { shouldShowAds } from "@/lib/entitlements/ads";
import { getEntitlementLimit, planEntitlements } from "@/lib/entitlements/config";
import { getPlanOffers, hasCompleteValidPlanOffers } from "@/lib/entitlements/pricing";
import { getMyEntitlementResolution, getMyEntitlements, resolveEntitlements } from "@/lib/entitlements/resolver";
import { supportEntitlementBoundary } from "@/lib/entitlements/support";
import { ENTITLEMENTS, UNLIMITED, hasEntitlement, isUnlimited } from "@/types/entitlements";

const config = getAiConfig({ AI_MAX_ANSWERS_PER_DAY: "50", AI_MAX_QUIZZES_PER_DAY: "20" });
const now = new Date("2026-09-14T10:00:00.000Z");
const validPlus = {
  subscription_plan: "PLUS",
  subscription_status: "ACTIVE",
  subscription_starts_at: "2026-09-13T10:00:00.000Z",
  subscription_ends_at: "2026-09-15T10:00:00.000Z",
};

describe("Phase 26 entitlements", () => {
  it("defines the complete typed entitlement vocabulary and preserves configured Free AI limits", () => {
    assert.deepEqual(ENTITLEMENTS, [
      "ADS_ENABLED", "PREMIUM_RESOURCES", "RESOURCE_ON_DEMAND", "PRIORITY_RESOURCE_REQUESTS", "PRIORITY_SUPPORT", "ADVANCED_ANALYTICS",
      "AI_ANSWER_LIMIT", "AI_QUIZ_LIMIT", "AI_ASSISTANT_LIMIT", "EXAM_SIMULATION_LIMIT",
    ]);
    const free = planEntitlements("FREE", { answersPerDay: 50, quizzesPerDay: 20 });
    assert.equal(free.ADS_ENABLED, true);
    assert.equal(free.AI_ANSWER_LIMIT, 50);
    assert.equal(free.AI_QUIZ_LIMIT, 20);
    assert.equal(free.AI_ASSISTANT_LIMIT, 50, "Assistant stays aligned with its shared answer tracker");
    assert.equal(free.EXAM_SIMULATION_LIMIT, 20, "Exam Simulation stays inside the established shared quiz tracker");
  });

  it("resolves only active/in-period Plus source data and represents unlimited explicitly", () => {
    const plus = resolveEntitlements(validPlus, config, now);
    assert.equal(plus.plan, "PLUS");
    assert.equal(plus.source, "subscription");
    assert.equal(hasEntitlement(plus, "PREMIUM_RESOURCES"), true);
    assert.equal(shouldShowAds(plus), false);
    assert.equal(getEntitlementLimit(plus, "AI_ANSWER_LIMIT"), UNLIMITED);
    assert.ok(isUnlimited(getEntitlementLimit(plus, "AI_QUIZ_LIMIT")));
    assert.notEqual(plus.entitlements.AI_ANSWER_LIMIT, Number.MAX_SAFE_INTEGER);
    assert.deepEqual(supportEntitlementBoundary(plus), { resourceOnDemand: true, priorityResourceRequests: true, prioritySupport: true });
  });

  it("fails closed to Free for forged, unknown, malformed, future, expired, paused, past-due and cancelled subscription data", () => {
    const invalidSources = [
      null,
      {},
      { ...validPlus, subscription_plan: "ENTERPRISE" },
      { ...validPlus, subscription_status: "FORGED_ACTIVE" },
      { ...validPlus, subscription_starts_at: "not-a-date" },
      { ...validPlus, subscription_ends_at: null },
      { ...validPlus, subscription_starts_at: "2026-09-15T10:00:00.000Z" },
      { ...validPlus, subscription_ends_at: "2026-09-14T09:59:59.999Z" },
      ...["PAST_DUE", "CANCELLED", "EXPIRED", "PAUSED"].map((subscription_status) => ({ ...validPlus, subscription_status })),
    ];
    for (const source of invalidSources) {
      const resolved = resolveEntitlements(source, config, now);
      assert.equal(resolved.plan, "FREE", JSON.stringify(source));
      assert.equal(resolved.source, "free", JSON.stringify(source));
      assert.equal(resolved.entitlements.PREMIUM_RESOURCES, false, JSON.stringify(source));
      assert.equal(resolved.entitlements.AI_ANSWER_LIMIT, 50, JSON.stringify(source));
    }
  });

  it("reads the one-row PostgREST RPC result and fails closed for malformed result shapes", async () => {
    const rpc = async () => ({ data: [validPlus], error: null });
    // Keep the RPC-boundary test independent of the machine clock. Runtime
    // entitlement callers still use the default current clock.
    const plus = await getMyEntitlements({ rpc } as never, config, now);
    assert.equal(plus.plan, "PLUS");

    const malformed = await getMyEntitlements({ rpc: async () => ({ data: [validPlus, validPlus], error: null }) } as never, config, now);
    assert.equal(malformed.plan, "FREE");
  });

  it("reports whether the authoritative source was established without changing the existing Free fallback", async () => {
    const noSubscription = await getMyEntitlementResolution({ rpc: async () => ({ data: [{ subscription_plan: null, subscription_status: null, subscription_starts_at: null, subscription_ends_at: null }], error: null }) } as never, config);
    assert.equal(noSubscription.established, true);
    assert.equal(noSubscription.snapshot.plan, "FREE");

    const malformed = await getMyEntitlementResolution({ rpc: async () => ({ data: [{ ...validPlus, subscription_ends_at: "not-a-date" }], error: null }) } as never, config);
    assert.equal(malformed.established, false);
    assert.equal(malformed.snapshot.plan, "FREE");
  });

  it("keeps the sole usage tracker compatible with explicit unlimited values", () => {
    const unlimited = recordAiUsageStatus({ operation: "answer", used: 8, limit: UNLIMITED, remaining: UNLIMITED, allowed: true, windowStart: now.toISOString() });
    assert.deepEqual(unlimited, { operation: "answer", used: 9, limit: UNLIMITED, remaining: UNLIMITED, allowed: true, windowStart: now.toISOString() });
    const finite = recordAiUsageStatus({ operation: "quiz", used: 19, limit: 20, remaining: 1, allowed: true, windowStart: now.toISOString() });
    assert.equal(finite.used, 20);
    assert.equal(finite.remaining, 0);
    assert.equal(finite.allowed, false);
  });

  it("keeps billing interval and price presentation separate from plan authorization", () => {
    const offers = getPlanOffers({ EXAMFORGE_PLUS_MONTHLY_PRICE_INR: "199", EXAMFORGE_PLUS_SEMESTER_PRICE_INR: "", EXAMFORGE_PLUS_ANNUAL_PRICE_INR: "999" });
    assert.deepEqual(offers.map((offer) => [offer.plan, offer.interval, offer.amountInr]), [
      ["PLUS", "MONTHLY", 199], ["PLUS", "SEMESTER", 299], ["PLUS", "ANNUAL", 999],
    ]);
    assert.equal(hasCompleteValidPlanOffers(offers), true);
    const invalid = getPlanOffers({ EXAMFORGE_PLUS_MONTHLY_PRICE_INR: "not-a-price" });
    assert.equal(invalid[0]?.amountInr, null);
    assert.equal(hasCompleteValidPlanOffers(invalid), false);
    // Neither amount nor interval is available to planEntitlements().
    assert.equal(planEntitlements("PLUS", { answersPerDay: 1, quizzesPerDay: 1 }).PREMIUM_RESOURCES, true);
  });
});
