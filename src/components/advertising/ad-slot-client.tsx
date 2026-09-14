"use client";

import type { AdRenderDecision } from "@/lib/advertising/types";

import { AdSenseProviderSlot } from "./providers/adsense-provider";
import { TestAdProviderSlot } from "./providers/test-ad-provider";

/** Client adapter boundary; pages never import a provider implementation. */
export function AdSlotClient({ decision }: { decision: Extract<AdRenderDecision, { render: true }> }) {
  if (decision.provider.kind === "test") return <TestAdProviderSlot slot={decision.slot} />;
  if (decision.provider.kind === "adsense") return <AdSenseProviderSlot provider={decision.provider} slot={decision.slot} />;
  return null;
}
