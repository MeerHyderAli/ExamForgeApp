import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AdSlotClient } from "@/components/advertising/ad-slot-client";
import { AdSenseProviderSlot } from "@/components/advertising/providers/adsense-provider";
import type { AdRenderDecision } from "@/lib/advertising/types";

const testDecision: Extract<AdRenderDecision, { render: true }> = {
  render: true,
  reason: "eligible",
  slot: { placement: "DASHBOARD", minHeightClass: "min-h-24" },
  provider: { kind: "test", allowedPlacements: ["DASHBOARD"] },
};
const adSenseProvider = {
  kind: "adsense" as const,
  clientId: "ca-pub-1234567890123456",
  slotId: "1234567890",
  personalization: "non_personalized" as const,
};

describe("Phase 28 AdSlot SSR boundary", () => {
  it("renders a labelled, non-network development preview only through a server-approved decision", () => {
    const html = renderToStaticMarkup(<AdSlotClient decision={testDecision} />);
    assert.match(html, /aria-label="Advertisement preview"/);
    assert.match(html, /data-ad-placement="DASHBOARD"/);
    assert.match(html, /data-ad-provider="test"/);
    assert.match(html, /no network request/);
    assert.doesNotMatch(html, /adsbygoogle|pagead2\.googlesyndication/i);
  });

  it("does not server-render an AdSense script or tracking slot before an explicit consent signal", () => {
    const html = renderToStaticMarkup(<AdSlotClient decision={{ ...testDecision, provider: adSenseProvider }} />);
    assert.equal(html, "");
    assert.doesNotMatch(html, /<script|adsbygoogle|pagead2\.googlesyndication/i);
  });

  it("uses an accessible reserved container only after a real-provider consent state is supplied", () => {
    const html = renderToStaticMarkup(<AdSenseProviderSlot provider={adSenseProvider} slot={testDecision.slot} initialConsent="granted" />);
    assert.match(html, /<aside[^>]*aria-label="Advertisement"/);
    assert.match(html, /data-ad-provider="adsense"/);
    // Lazy loading prevents an SSR provider tag/request.
    assert.doesNotMatch(html, /<script|adsbygoogle|data-ad-client/i);
  });
});
