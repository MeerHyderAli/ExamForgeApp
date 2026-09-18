import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { LockedFeatureCta } from "@/components/entitlements/locked-feature-cta";
import { UpgradeCta } from "@/components/entitlements/upgrade-cta";
import { PricingPage } from "@/components/entitlements/pricing-page";
import { PlanStatus } from "@/components/profile/plan-status";
import { freeEntitlementSnapshot, planEntitlements } from "@/lib/entitlements/config";
import { UNLIMITED } from "@/types";

describe("Phase 26 entitlement UI", () => {
  it("renders an accessible locked-feature CTA without a fake checkout", () => {
    const html = renderToStaticMarkup(<LockedFeatureCta title="Premium resources" description="Protected server-side." />);
    assert.match(html, /Plus feature/);
    assert.match(html, /Premium resources/);
    assert.match(html, /href="\/plans"/);
    assert.doesNotMatch(html, /checkout|razorpay|payment/i);
  });

  it("reuses the centralized non-blocking upgrade prompt for real Free-plan limits", () => {
    const html = renderToStaticMarkup(<UpgradeCta compact title="Need more AI answers today?" description="Plus removes the daily Ask AI limit." />);
    assert.match(html, /Get more with Plus/);
    assert.match(html, /Need more AI answers today/);
    assert.match(html, /Upgrade to Plus/);
    assert.match(html, /data-upgrade-cta/);
    assert.doesNotMatch(html, /checkout|razorpay|payment/i);
  });

  it("renders plan comparison and keeps checkout clearly unavailable without secure billing setup", () => {
    const html = renderToStaticMarkup(<PricingPage offers={[
      { plan: "PLUS", interval: "MONTHLY", currency: "INR", amountInr: 199 },
      { plan: "PLUS", interval: "SEMESTER", currency: "INR", amountInr: null },
      { plan: "PLUS", interval: "ANNUAL", currency: "INR", amountInr: 999 },
    ]} razorpayKeyId={null} isSignedIn={false} subscription={null} />);
    assert.match(html, /<h1[^>]*>Choose the access that fits your preparation/);
    assert.match(html, /Monthly/);
    assert.match(html, /₹199/);
    assert.match(html, /Sign in to upgrade/);
    assert.doesNotMatch(html, /Buy now|Payment successful/i);
  });

  it("shows a truthful Free account surface without inventing billing activity", () => {
    const snapshot = freeEntitlementSnapshot({ answersPerDay: 50, quizzesPerDay: 20 });
    const html = renderToStaticMarkup(<PlanStatus entitlements={snapshot} subscription={null} />);
    assert.match(html, /Plan &amp; access/);
    assert.match(html, /Free/);
    assert.match(html, /No subscription record is currently available/);
    assert.doesNotMatch(html, /Active subscription/);
  });

  it("shows a valid Plus period and keeps unlimited values out of visible numeric sentinel copy", () => {
    const html = renderToStaticMarkup(<PlanStatus
      entitlements={{ plan: "PLUS", source: "subscription", subscriptionStatus: "ACTIVE", entitlements: planEntitlements("PLUS", { answersPerDay: 50, quizzesPerDay: 20 }) }}
      subscription={{ plan: "PLUS", billingInterval: "MONTHLY", status: "ACTIVE", startsAt: "2026-09-01T00:00:00.000Z", endsAt: "2026-10-01T00:00:00.000Z", cancelledAt: null, cancelAtPeriodEnd: false }}
    />);
    assert.match(html, /Plus features are active/);
    assert.match(html, /Subscription status/);
    assert.doesNotMatch(html, new RegExp(String(Number.MAX_SAFE_INTEGER)));
    assert.equal(planEntitlements("PLUS", { answersPerDay: 50, quizzesPerDay: 20 }).AI_ANSWER_LIMIT, UNLIMITED);
  });
});
