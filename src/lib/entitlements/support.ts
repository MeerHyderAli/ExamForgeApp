import type { EntitlementSnapshot } from "@/types/entitlements";
import { hasEntitlement } from "@/types/entitlements";

/**
 * Central policy seam for future support operations. Phase 25's existing
 * in-app request creation deliberately does not branch on these flags: Free
 * users retain the exact workflow and Plus receives no promised SLA.
 */
export function supportEntitlementBoundary(snapshot: EntitlementSnapshot) {
  return {
    resourceOnDemand: hasEntitlement(snapshot, "RESOURCE_ON_DEMAND"),
    priorityResourceRequests: hasEntitlement(snapshot, "PRIORITY_RESOURCE_REQUESTS"),
    prioritySupport: hasEntitlement(snapshot, "PRIORITY_SUPPORT"),
  } as const;
}
