import type { AdvertisingConfig } from "./config";

export interface AdvertisingCspSources {
  script: readonly string[];
  connect: readonly string[];
  frame: readonly string[];
  image: readonly string[];
}

const NONE: AdvertisingCspSources = { script: [], connect: [], frame: [], image: [] };

/**
 * Narrow documented AdSense hosts only. These are attached only after a valid
 * AdSense configuration exists; no wildcard and no unsafe script relaxation.
 * Validate browser CSP reports before broadening anything for a provider.
 */
const ADSENSE: AdvertisingCspSources = {
  script: ["https://pagead2.googlesyndication.com"],
  connect: ["https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net"],
  frame: ["https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net", "https://tpc.googlesyndication.com"],
  image: ["https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net", "https://tpc.googlesyndication.com"],
};

export function advertisingCspSources(config: AdvertisingConfig): AdvertisingCspSources {
  return config.status === "ready" && config.provider?.kind === "adsense" ? ADSENSE : NONE;
}
