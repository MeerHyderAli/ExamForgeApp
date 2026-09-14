import type { AdvertisingConsentStatus } from "./types";

/**
 * Consent is deliberately independent of entitlement and provider selection.
 * Phase 28 does not add a CMP, cookie banner, profile, or database record.
 * A reviewed CMP can write this narrowly scoped first-party signal and dispatch
 * the event below; unknown/denied means no network provider load.
 */
export const ADVERTISING_CONSENT_COOKIE = "examforge_advertising_consent";
export const ADVERTISING_CONSENT_EVENT = "examforge-advertising-consent-change";

export function parseAdvertisingConsent(cookie: string | undefined): AdvertisingConsentStatus {
  if (!cookie) return "unknown";
  const encoded = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${ADVERTISING_CONSENT_COOKIE}=`));
  if (!encoded) return "unknown";
  let raw: string;
  try {
    raw = decodeURIComponent(encoded.slice(ADVERTISING_CONSENT_COOKIE.length + 1));
  } catch {
    return "unknown";
  }
  return raw === "granted" ? "granted" : raw === "denied" ? "denied" : "unknown";
}

/** Test previews have no network provider; all real providers require consent. */
export function mayLoadAdvertisingProvider(status: AdvertisingConsentStatus, providerKind: "test" | "adsense"): boolean {
  return providerKind === "test" ? true : status === "granted";
}
