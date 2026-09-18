import "server-only";

import { cache } from "react";

import { createClient } from "@/lib/supabase/server";

import { getMyEntitlementResolution, type EntitlementResolution } from "./resolver";

/**
 * Request-scoped entitlement resolution.
 *
 * `getMyEntitlementResolution(db, …)` issues one `get_my_entitlement_state`
 * RPC per call, and several server components can resolve entitlements in the
 * same render — the dashboard's upgrade/ad section plus every `<AdSlot>` that
 * falls back to fetching its own eligibility. Each was a separate round-trip.
 *
 * This wrapper is memoised with React `cache` keyed by nothing (it creates its
 * own RLS-scoped client internally), so ALL self-fetching callers in one
 * request share a single RPC. It is per-request only — React `cache` never
 * shares results across requests — so no authorization decision is cached
 * beyond the request that computed it. Callers that already hold a resolver
 * result (e.g. a page that fetched it for adjacent account UI) should keep
 * passing it down explicitly rather than calling this.
 */
export const resolveMyEntitlementsForRequest = cache(
  async (): Promise<EntitlementResolution> => {
    const db = await createClient();
    return getMyEntitlementResolution(db);
  }
);
