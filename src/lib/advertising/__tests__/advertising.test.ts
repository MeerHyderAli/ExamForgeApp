import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { advertisingCspSources } from "@/lib/advertising/csp";
import { getAdvertisingConfig } from "@/lib/advertising/config";
import { getAdRenderDecision } from "@/lib/advertising/decision";
import { mayLoadAdvertisingProvider, parseAdvertisingConsent } from "@/lib/advertising/consent";
import { freeEntitlementSnapshot, planEntitlements } from "@/lib/entitlements/config";
import { resolveEntitlements } from "@/lib/entitlements/resolver";
import type { AdvertisingEligibility } from "@/lib/advertising/decision";
import type { EntitlementSnapshot } from "@/types/entitlements";

const limits = { answersPerDay: 50, quizzesPerDay: 20 };
const free: EntitlementSnapshot = freeEntitlementSnapshot(limits);
const plus: EntitlementSnapshot = {
  plan: "PLUS",
  source: "subscription",
  subscriptionStatus: "ACTIVE",
  entitlements: planEntitlements("PLUS", limits),
};
const eligible = (snapshot: EntitlementSnapshot): AdvertisingEligibility => ({ established: true, snapshot });
const testConfig = getAdvertisingConfig({ EXAMFORGE_AD_PROVIDER: "test", NODE_ENV: "test" });

// These decisions are always server-side; they model a verified resolver
// result, never client-provided plan or ADS_ENABLED values.
describe("Phase 28 advertising policy", () => {
  it("renders approved configured placement only for a confirmed Free entitlement", () => {
    const decision = getAdRenderDecision(eligible(free), "DASHBOARD", testConfig);
    assert.deepEqual(decision, {
      render: true,
      reason: "eligible",
      slot: { placement: "DASHBOARD", minHeightClass: "min-h-24" },
      provider: { kind: "test", allowedPlacements: ["DASHBOARD", "STUDENT_CORNER", "STUDY_PLAN", "PERFORMANCE"] },
    });
  });

  it("does not render or initialize a provider for Plus, malformed source, unsupported placement, or unconfigured slots", () => {
    assert.deepEqual(getAdRenderDecision(eligible(plus), "DASHBOARD", testConfig), { render: false, reason: "ads_disabled" });
    assert.deepEqual(getAdRenderDecision({ established: false, snapshot: free }, "DASHBOARD", testConfig), { render: false, reason: "entitlement_unavailable" });
    assert.deepEqual(getAdRenderDecision(eligible(free), "EXAM_QUESTION", testConfig), { render: false, reason: "unsupported_placement" });
    assert.deepEqual(getAdRenderDecision(eligible(free), "RESULTS", testConfig), { render: false, reason: "placement_unconfigured" });
    assert.deepEqual(getAdRenderDecision(eligible(free), "DASHBOARD", getAdvertisingConfig({})), { render: false, reason: "provider_unavailable" });
  });

  it("treats an expired but syntactically valid Plus source as Free, while invalid source state never becomes ad eligible", () => {
    const expired = resolveEntitlements({
      subscription_plan: "PLUS",
      subscription_status: "EXPIRED",
      subscription_starts_at: "2026-08-01T00:00:00.000Z",
      subscription_ends_at: "2026-09-01T00:00:00.000Z",
    }, undefined, new Date("2026-09-14T00:00:00.000Z"));
    assert.equal(expired.entitlements.ADS_ENABLED, true);
    assert.equal(getAdRenderDecision(eligible(expired), "DASHBOARD", testConfig).render, true);
    assert.equal(getAdRenderDecision({ established: false, snapshot: expired }, "DASHBOARD", testConfig).render, false);
  });

  it("centralizes safe provider configuration and rejects production previews, invalid IDs, personalized mode, and missing slots", () => {
    assert.equal(getAdvertisingConfig({ EXAMFORGE_AD_PROVIDER: "test", NODE_ENV: "production" }).status, "invalid");
    assert.equal(getAdvertisingConfig({ EXAMFORGE_AD_PROVIDER: "adsense", EXAMFORGE_ADSENSE_CLIENT_ID: "wrong", EXAMFORGE_ADSENSE_NON_PERSONALIZED: "true", EXAMFORGE_ADSENSE_SLOT_DASHBOARD: "123456" }).status, "invalid");
    assert.equal(getAdvertisingConfig({ EXAMFORGE_AD_PROVIDER: "adsense", EXAMFORGE_ADSENSE_CLIENT_ID: "ca-pub-1234567890123456", EXAMFORGE_ADSENSE_NON_PERSONALIZED: "false", EXAMFORGE_ADSENSE_SLOT_DASHBOARD: "123456" }).status, "invalid");
    assert.equal(getAdvertisingConfig({ EXAMFORGE_AD_PROVIDER: "adsense", EXAMFORGE_ADSENSE_CLIENT_ID: "ca-pub-1234567890123456", EXAMFORGE_ADSENSE_NON_PERSONALIZED: "true" }).reason, "missing_configuration");
  });

  it("allows only centrally selected AdSense slots and emits no user, academic, subscription, or payment data", () => {
    const config = getAdvertisingConfig({
      EXAMFORGE_AD_PROVIDER: "adsense",
      EXAMFORGE_ADSENSE_CLIENT_ID: "ca-pub-1234567890123456",
      EXAMFORGE_ADSENSE_NON_PERSONALIZED: "true",
      EXAMFORGE_ADSENSE_SLOT_DASHBOARD: "1234567890",
      EXAMFORGE_ADSENSE_SLOT_PERFORMANCE: "9876543210",
    });
    const decision = getAdRenderDecision(eligible(free), "DASHBOARD", config);
    assert.equal(decision.render, true);
    assert.equal(getAdRenderDecision(eligible(free), "STUDY_PLAN", config).reason, "placement_unconfigured");
    const serialized = JSON.stringify(decision);
    assert.doesNotMatch(serialized, /9876543210/, "the client receives only the selected placement slot");
    for (const sensitive of ["user", "academic", "grade", "mark", "subscription", "payment", "result", "quiz"]) {
      assert.doesNotMatch(serialized.toLowerCase(), new RegExp(sensitive));
    }
  });

  it("keeps CSP additions narrow and only enables them for valid configured AdSense", () => {
    const disabled = advertisingCspSources(getAdvertisingConfig({}));
    assert.deepEqual(disabled, { script: [], connect: [], frame: [], image: [] });
    const adSense = advertisingCspSources(getAdvertisingConfig({
      EXAMFORGE_AD_PROVIDER: "adsense",
      EXAMFORGE_ADSENSE_CLIENT_ID: "ca-pub-1234567890123456",
      EXAMFORGE_ADSENSE_NON_PERSONALIZED: "true",
      EXAMFORGE_ADSENSE_SLOT_DASHBOARD: "1234567890",
    }));
    assert.deepEqual(adSense.script, ["https://pagead2.googlesyndication.com"]);
    for (const source of [...adSense.script, ...adSense.connect, ...adSense.frame, ...adSense.image]) assert.doesNotMatch(source, /\*/);
  });

  it("keeps provider imports out of prohibited routes and confines AdSlot use to the approved initial surfaces", async () => {
    const allowed = [
      "src/app/(protected)/(app)/dashboard/page.tsx",
      "src/app/(protected)/(app)/student-corner/page.tsx",
      "src/app/(protected)/(app)/study-plan/page.tsx",
      "src/app/(protected)/(app)/performance/page.tsx",
    ];
    for (const file of allowed) assert.match(await readFile(file, "utf8"), /<AdSlot placement="(?:DASHBOARD|STUDENT_CORNER|STUDY_PLAN|PERFORMANCE)"/);
    const prohibited = [
      "src/app/(protected)/(app)/quiz/page.tsx",
      "src/app/(protected)/(app)/quiz/exam/[attemptId]/page.tsx",
      "src/app/(protected)/(app)/quiz/result/[attemptId]/page.tsx",
      "src/app/(protected)/(app)/assistant/page.tsx",
      "src/app/(protected)/(app)/ask/page.tsx",
      "src/app/(protected)/(app)/support/page.tsx",
      "src/app/(protected)/(app)/results/page.tsx",
      "src/app/plans/page.tsx",
      "src/app/(protected)/(app)/profile/page.tsx",
    ];
    for (const file of prohibited) assert.doesNotMatch(await readFile(file, "utf8"), /components\/advertising|<AdSlot/);
  });

  it("requires an explicit reviewed consent signal for a real provider and parses no other cookie as consent", () => {
    assert.equal(parseAdvertisingConsent("theme=dark"), "unknown");
    assert.equal(parseAdvertisingConsent("examforge_advertising_consent=%"), "unknown");
    assert.equal(parseAdvertisingConsent("theme=dark; examforge_advertising_consent=granted"), "granted");
    assert.equal(parseAdvertisingConsent("examforge_advertising_consent=denied"), "denied");
    assert.equal(mayLoadAdvertisingProvider("unknown", "adsense"), false);
    assert.equal(mayLoadAdvertisingProvider("denied", "adsense"), false);
    assert.equal(mayLoadAdvertisingProvider("granted", "adsense"), true);
    assert.equal(mayLoadAdvertisingProvider("unknown", "test"), true);
  });
});
