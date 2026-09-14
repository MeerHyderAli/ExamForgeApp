import "server-only";

export { hasEntitlement } from "@/types/entitlements";
export { planEntitlements, freeEntitlementSnapshot, getEntitlementLimit, type FreeUsageLimits } from "./config";
export { shouldShowAds } from "./ads";
export { supportEntitlementBoundary } from "./support";
export { getMyEntitlements, getMyEntitlementResolution, getMySubscriptionSummary, resolveEntitlements, type EntitlementResolution, type EntitlementSourceRow } from "./resolver";
