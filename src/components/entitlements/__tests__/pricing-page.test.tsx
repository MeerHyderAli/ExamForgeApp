import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PricingPage } from "@/components/entitlements/pricing-page";
import { getPlanOffers } from "@/lib/entitlements/pricing";

describe("PricingPage", () => {
  it("presents Free and provider-neutral Plus value without exposing a provider plan ID", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId={null} isSignedIn={false} subscription={null} />);
    assert.match(html, /Core Student Corner resources/);
    assert.match(html, /Premium Student Corner resources/);
    assert.match(html, /Sign in to upgrade/);
    assert.doesNotMatch(html, /plan_[a-zA-Z0-9]/);
  });

  it("shows every signed-in Free student an honest disabled upgrade control when billing setup is unavailable", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId={null} isSignedIn subscription={null} />);
    assert.match(html, /checkout is not configured yet/i);
    assert.match(html, /<button[^>]*disabled[^>]*>[\s\S]*Upgrade to Plus/);
    assert.doesNotMatch(html, /rzp_test/);
  });

  it("surfaces only implemented Plus benefits and labels the six-month semester offer", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId={null} isSignedIn={false} subscription={null} />);
    assert.match(html, /Semester \(6 months\)/);
    assert.match(html, /Unlimited Ask AI and AI Assistant requests/);
    assert.match(html, /Unlimited quiz and Exam Simulation generations/);
    assert.match(html, /No ads on participating study pages when advertising is configured/);
    assert.doesNotMatch(html, /priority support|advanced analytics|resource-on-demand/i);
  });

  it("shows management rather than another checkout for an existing lifecycle record", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId="rzp_test_public" isSignedIn subscription={{ plan: "PLUS", status: "ACTIVE", startsAt: "2026-09-01T00:00:00Z", endsAt: "2026-10-01T00:00:00Z", cancelAtPeriodEnd: false, cancelledAt: null, billingInterval: "MONTHLY" }} />);
    assert.match(html, /Manage subscription/);
    assert.doesNotMatch(html, /rzp_test_public/);
  });
});
