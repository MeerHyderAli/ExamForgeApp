"use client";

import { useEffect, useRef, useState } from "react";

import { ADVERTISING_CONSENT_EVENT, mayLoadAdvertisingProvider, parseAdvertisingConsent } from "@/lib/advertising/consent";
import type { AdSlot, AdSenseSlotProvider, AdvertisingConsentStatus } from "@/lib/advertising/types";

import { ensureAdSenseScript, requestAdSenseSlot, type AdSenseScriptDocument } from "./adsense-loader";

type AdSenseProviderSlotProps = {
  provider: AdSenseSlotProvider;
  slot: AdSlot;
  /** Allows a future reviewed CMP adapter to supply a change-safe initial state. */
  initialConsent?: AdvertisingConsentStatus;
};

/**
 * AdSense-specific adapter. It receives only central provider/placement DTOs,
 * never a user profile, academic information, entitlement snapshot or payment
 * state. Without consent it returns no DOM and does not insert a script.
 */
export function AdSenseProviderSlot({ provider, slot, initialConsent = "unknown" }: AdSenseProviderSlotProps) {
  const [consent, setConsent] = useState<AdvertisingConsentStatus>(initialConsent);

  useEffect(() => {
    const update = () => setConsent(parseAdvertisingConsent(document.cookie));
    update();
    window.addEventListener(ADVERTISING_CONSENT_EVENT, update);
    return () => window.removeEventListener(ADVERTISING_CONSENT_EVENT, update);
  }, []);

  if (!mayLoadAdvertisingProvider(consent, "adsense")) return null;
  return <LazyAdSenseSlot provider={provider} slot={slot} providerSlot={provider.slotId} />;
}

function LazyAdSenseSlot({ provider, slot, providerSlot }: { provider: AdSenseSlotProvider; slot: AdSlot; providerSlot: string }) {
  const elementRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const Observer = globalThis.IntersectionObserver;
    if (typeof Observer !== "function") {
      const timeout = globalThis.setTimeout(() => setVisible(true), 0);
      return () => globalThis.clearTimeout(timeout);
    }
    const observer = new Observer((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void ensureAdSenseScript(document as unknown as AdSenseScriptDocument, provider)
      .then(() => {
        if (!cancelled && !requestAdSenseSlot(window as unknown as import("./adsense-loader").AdSenseWindow)) setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [provider, visible]);

  // Ordinary provider errors are deliberately invisible and never block study.
  if (failed) return null;

  return (
    <aside
      ref={elementRef}
      aria-label="Advertisement"
      data-ad-placement={slot.placement}
      data-ad-provider="adsense"
      className={`${slot.minHeightClass} border-muted-foreground/25 bg-muted/20 w-full overflow-hidden rounded-xl border px-2 py-2`}
    >
      {visible ? (
        <ins
          className="adsbygoogle block w-full"
          data-ad-client={provider.clientId}
          data-ad-slot={providerSlot}
          data-ad-format="auto"
          data-full-width-responsive="true"
          data-npa="1"
        />
      ) : null}
    </aside>
  );
}
