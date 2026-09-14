import "server-only";

import { shouldShowAds } from "@/lib/entitlements/ads";
import type { EntitlementSnapshot } from "@/types/entitlements";

import type { AdvertisingConfig } from "./config";
import { AD_PLACEMENTS, type AdPlacement, type AdRenderDecision } from "./types";

export interface AdvertisingEligibility {
  /** False when the authoritative resolver/RPC could not establish source integrity. */
  established: boolean;
  snapshot: EntitlementSnapshot;
}

export function isAdPlacement(value: unknown): value is AdPlacement {
  return typeof value === "string" && (AD_PLACEMENTS as readonly string[]).includes(value);
}

/**
 * The only conversion from an entitlement snapshot to an ad-render decision.
 * Provider/configuration state cannot grant eligibility, and a client cannot
 * supply a snapshot to this server-only policy function.
 */
export function getAdRenderDecision(
  eligibility: AdvertisingEligibility,
  placement: unknown,
  config: AdvertisingConfig
): AdRenderDecision {
  if (!isAdPlacement(placement)) return { render: false, reason: "unsupported_placement" };
  if (!eligibility.established) return { render: false, reason: "entitlement_unavailable" };
  if (!shouldShowAds(eligibility.snapshot)) return { render: false, reason: "ads_disabled" };
  if (config.status !== "ready" || !config.provider) return { render: false, reason: "provider_unavailable" };
  if (config.provider.kind === "test" && !config.provider.allowedPlacements.includes(placement)) {
    return { render: false, reason: "placement_unconfigured" };
  }
  if (config.provider.kind === "adsense") {
    const slotId = config.provider.slots[placement];
    if (!slotId) return { render: false, reason: "placement_unconfigured" };
    return {
      render: true,
      reason: "eligible",
      slot: { placement, minHeightClass: "min-h-24" },
      provider: { kind: "adsense", clientId: config.provider.clientId, slotId, personalization: config.provider.personalization },
    };
  }
  return { render: true, reason: "eligible", slot: { placement, minHeightClass: "min-h-24" }, provider: config.provider };
}
