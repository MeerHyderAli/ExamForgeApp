import type { EntitlementSnapshot } from "@/types/entitlements";
import { hasEntitlement } from "@/types/entitlements";

/**
 * Ad-visibility policy seam only. This phase renders no ad slot, network
 * request, script or placeholder advertisement; future ad code must ask this
 * helper using a server-resolved snapshot.
 */
export function shouldShowAds(snapshot: EntitlementSnapshot): boolean {
  return hasEntitlement(snapshot, "ADS_ENABLED");
}
