/**
 * Provider-neutral vocabulary for the deliberately small Phase 28 ad surface.
 * Pages can only request these placements; provider-specific identifiers never
 * appear in page JSX or in the entitlement resolver.
 */
export const AD_PLACEMENTS = [
  "DASHBOARD",
  "STUDENT_CORNER",
  "RESOURCE_LIST",
  "RESULTS",
  "PERFORMANCE",
  "READINESS",
  "STUDY_PLAN",
] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];

export const AD_PROVIDER_KINDS = ["none", "test", "adsense"] as const;
export type AdProviderKind = (typeof AD_PROVIDER_KINDS)[number];

export type AdvertisingConsentStatus = "unknown" | "granted" | "denied" | "not_required";

export interface TestAdProvider {
  kind: "test";
  /** Never enabled in production; renders a labelled development preview only. */
  allowedPlacements: readonly AdPlacement[];
}

export interface AdSenseProvider {
  kind: "adsense";
  /** Publisher identifier is public only inside a rendered provider slot. */
  clientId: string;
  /** Slot id is selected from centrally configured approved placements. */
  slots: Readonly<Partial<Record<AdPlacement, string>>>;
  /** ExamForge never sends custom targeting and requests non-personalized ads. */
  personalization: "non_personalized";
}

export type AdProvider = TestAdProvider | AdSenseProvider;

/** The client receives only the central slot selected for this render. */
export interface AdSenseSlotProvider {
  kind: "adsense";
  clientId: string;
  slotId: string;
  personalization: "non_personalized";
}

export type AdRenderProvider = TestAdProvider | AdSenseSlotProvider;

export interface AdSlot {
  placement: AdPlacement;
  /** A modest reservation applied only for an eligible Free-user slot. */
  minHeightClass: "min-h-24";
}

export type AdRenderReason =
  | "eligible"
  | "ads_disabled"
  | "entitlement_unavailable"
  | "unsupported_placement"
  | "provider_unavailable"
  | "placement_unconfigured";

/** A safe, RSC-serializable outcome. It contains no user, academic, or payment data. */
export type AdRenderDecision =
  | {
      render: true;
      reason: "eligible";
      slot: AdSlot;
      provider: AdRenderProvider;
    }
  | {
      render: false;
      reason: Exclude<AdRenderReason, "eligible">;
    };
