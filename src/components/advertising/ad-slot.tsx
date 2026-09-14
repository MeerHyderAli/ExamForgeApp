import "server-only";

import { getAdvertisingConfig } from "@/lib/advertising/config";
import { getAdRenderDecision } from "@/lib/advertising/decision";
import { getMyEntitlementResolution } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import type { AdPlacement } from "@/lib/advertising/types";

import { AdSlotClient } from "./ad-slot-client";

/**
 * Server entitlement/configuration boundary for every rendered advertisement.
 * Any auth, database, resolver, configuration or provider anomaly renders
 * nothing. The client never receives an entitlement object to override.
 */
export async function AdSlot({ placement }: { placement: AdPlacement }) {
  let decision;
  try {
    const db = await createClient();
    const entitlement = await getMyEntitlementResolution(db);
    decision = getAdRenderDecision(entitlement, placement, getAdvertisingConfig());
  } catch {
    return null;
  }
  return decision.render ? <AdSlotClient decision={decision} /> : null;
}
