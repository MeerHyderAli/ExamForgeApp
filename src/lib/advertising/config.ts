import type { AdPlacement, AdProvider, AdSenseProvider, TestAdProvider } from "./types";

export type AdvertisingConfigStatus = "disabled" | "invalid" | "ready";

export interface AdvertisingConfig {
  status: AdvertisingConfigStatus;
  /** Reason is intentionally safe for docs/tests, not intended for student UI. */
  reason: "provider_disabled" | "missing_configuration" | "invalid_configuration" | null;
  provider: AdProvider | null;
}

export type AdvertisingEnvironment = Record<string, string | undefined>;

const INITIAL_AD_PLACEMENTS = ["DASHBOARD", "STUDENT_CORNER", "STUDY_PLAN", "PERFORMANCE"] as const satisfies readonly AdPlacement[];
const ADSENSE_SLOT_ENV: Readonly<Record<AdPlacement, string>> = {
  DASHBOARD: "EXAMFORGE_ADSENSE_SLOT_DASHBOARD",
  STUDENT_CORNER: "EXAMFORGE_ADSENSE_SLOT_STUDENT_CORNER",
  RESOURCE_LIST: "EXAMFORGE_ADSENSE_SLOT_RESOURCE_LIST",
  RESULTS: "EXAMFORGE_ADSENSE_SLOT_RESULTS",
  PERFORMANCE: "EXAMFORGE_ADSENSE_SLOT_PERFORMANCE",
  READINESS: "EXAMFORGE_ADSENSE_SLOT_READINESS",
  STUDY_PLAN: "EXAMFORGE_ADSENSE_SLOT_STUDY_PLAN",
};

const ADSENSE_CLIENT_ID = /^ca-pub-\d{16}$/;
const ADSENSE_SLOT_ID = /^\d{6,20}$/;

function value(env: AdvertisingEnvironment, name: string): string {
  return env[name]?.trim() ?? "";
}

function disabled(reason: AdvertisingConfig["reason"]): AdvertisingConfig {
  return { status: reason === "provider_disabled" ? "disabled" : "invalid", reason, provider: null };
}

/**
 * Server-only callers select the provider from these non-public variables and
 * pass only a safe, placement-specific provider DTO to a client slot. The
 * test provider is rejected in production so a preview can never become an ad.
 */
export function getAdvertisingConfig(env: AdvertisingEnvironment = process.env): AdvertisingConfig {
  const provider = value(env, "EXAMFORGE_AD_PROVIDER").toLowerCase() || "none";
  if (provider === "none") return disabled("provider_disabled");

  if (provider === "test") {
    if (env.NODE_ENV === "production") return disabled("invalid_configuration");
    const testProvider: TestAdProvider = { kind: "test", allowedPlacements: INITIAL_AD_PLACEMENTS };
    return { status: "ready", reason: null, provider: testProvider };
  }

  if (provider !== "adsense") return disabled("invalid_configuration");
  const clientId = value(env, "EXAMFORGE_ADSENSE_CLIENT_ID");
  // The architecture intentionally supports only non-personalized delivery.
  if (!ADSENSE_CLIENT_ID.test(clientId) || value(env, "EXAMFORGE_ADSENSE_NON_PERSONALIZED") !== "true") {
    return disabled("invalid_configuration");
  }

  const slots: Partial<Record<AdPlacement, string>> = {};
  for (const placement of Object.keys(ADSENSE_SLOT_ENV) as AdPlacement[]) {
    const slotId = value(env, ADSENSE_SLOT_ENV[placement]);
    if (!slotId) continue;
    if (!ADSENSE_SLOT_ID.test(slotId)) return disabled("invalid_configuration");
    slots[placement] = slotId;
  }
  if (Object.keys(slots).length === 0) return disabled("missing_configuration");

  const adSenseProvider: AdSenseProvider = { kind: "adsense", clientId, slots, personalization: "non_personalized" };
  return { status: "ready", reason: null, provider: adSenseProvider };
}

export function adSenseSlotEnvironmentName(placement: AdPlacement): string {
  return ADSENSE_SLOT_ENV[placement];
}
