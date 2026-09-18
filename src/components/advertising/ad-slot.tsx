import "server-only";

import { getAdvertisingConfig } from "@/lib/advertising/config";
import { getAdRenderDecision, type AdvertisingEligibility } from "@/lib/advertising/decision";
import { getMyEntitlementResolution } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import type { AdPlacement } from "@/lib/advertising/types";

import { AdSlotClient } from "./ad-slot-client";

/**
 * Server entitlement/configuration boundary for every rendered advertisement.
 * Any auth, database, resolver, configuration or provider anomaly renders
 * nothing. The client never receives an entitlement object to override.
 */
export async function AdSlot({ placement, eligibility }: { placement: AdPlacement; eligibility?: AdvertisingEligibility }) {
  let decision;
  try {
    // A parent server component may provide the same trusted resolver output
    // it already fetched for adjacent account UI. The prop type is server-only
    // and pages never receive this data in a client component; callers cannot
    // use it to override the provider/configuration decision.
    const entitlement: AdvertisingEligibility = eligibility ?? (await createClient().then((db) => getMyEntitlementResolution(db)));
    decision = getAdRenderDecision(entitlement, placement, getAdvertisingConfig());
  } catch {
    return null;
  }
  return decision.render ? <AdSlotClient decision={decision} /> : null;
}
