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

  it("keeps checkout informational when billing setup is unavailable", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId={null} isSignedIn subscription={null} />);
    assert.match(html, /checkout is not configured yet/i);
    assert.doesNotMatch(html, /rzp_test/);
  });

  it("shows management rather than another checkout for an existing lifecycle record", () => {
    const html = renderToStaticMarkup(<PricingPage offers={getPlanOffers()} razorpayKeyId="rzp_test_public" isSignedIn subscription={{ plan: "PLUS", status: "ACTIVE", startsAt: "2026-09-01T00:00:00Z", endsAt: "2026-10-01T00:00:00Z", cancelAtPeriodEnd: false, cancelledAt: null, billingInterval: "MONTHLY" }} />);
    assert.match(html, /Manage subscription/);
    assert.doesNotMatch(html, /rzp_test_public/);
  });
});
