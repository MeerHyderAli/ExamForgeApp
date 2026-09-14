import { z } from "zod";

import type { BillingInterval } from "@/types/billing";
import { BILLING_INTERVALS } from "@/types/billing";
import type { Plan } from "@/types/entitlements";

/**
 * Presentation-only offer metadata. It is intentionally kept outside the
 * entitlement resolver: changing a price or billing interval can never grant
 * access. Checkout is separately gated by complete Phase 27 Test Mode setup.
 */
export { BILLING_INTERVALS, type BillingInterval } from "@/types/billing";

export interface PlanOffer {
  plan: Plan;
  interval: BillingInterval;
  currency: "INR";
  /** null means explicitly invalid/unavailable product metadata; checkout is disabled. */
  amountInr: number | null;
}

const price = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().positive().max(1_000_000).optional()
);
/** Provisional, configurable display/product metadata — never authorization input. */
const DEFAULT_PLUS_PRICES: Record<BillingInterval, number> = {
  MONTHLY: 149,
  SEMESTER: 299,
  ANNUAL: 499,
};

export type PricingEnv = Partial<Record<"EXAMFORGE_PLUS_MONTHLY_PRICE_INR" | "EXAMFORGE_PLUS_SEMESTER_PRICE_INR" | "EXAMFORGE_PLUS_ANNUAL_PRICE_INR", string | undefined>>;

function readPricingEnv(): PricingEnv {
  return {
    EXAMFORGE_PLUS_MONTHLY_PRICE_INR: process.env.EXAMFORGE_PLUS_MONTHLY_PRICE_INR,
    EXAMFORGE_PLUS_SEMESTER_PRICE_INR: process.env.EXAMFORGE_PLUS_SEMESTER_PRICE_INR,
    EXAMFORGE_PLUS_ANNUAL_PRICE_INR: process.env.EXAMFORGE_PLUS_ANNUAL_PRICE_INR,
  };
}

function configuredPrice(raw: string | undefined, fallback: number): number | null {
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = price.safeParse(raw);
  return parsed.success && parsed.data !== undefined ? parsed.data : null;
}

/** Missing display values use documented provisional defaults; an explicitly invalid value disables checkout safely. */
export function getPlanOffers(env: PricingEnv = readPricingEnv()): readonly PlanOffer[] {
  return [
    { plan: "PLUS", interval: "MONTHLY", currency: "INR", amountInr: configuredPrice(env.EXAMFORGE_PLUS_MONTHLY_PRICE_INR, DEFAULT_PLUS_PRICES.MONTHLY) },
    { plan: "PLUS", interval: "SEMESTER", currency: "INR", amountInr: configuredPrice(env.EXAMFORGE_PLUS_SEMESTER_PRICE_INR, DEFAULT_PLUS_PRICES.SEMESTER) },
    { plan: "PLUS", interval: "ANNUAL", currency: "INR", amountInr: configuredPrice(env.EXAMFORGE_PLUS_ANNUAL_PRICE_INR, DEFAULT_PLUS_PRICES.ANNUAL) },
  ];
}

/** Checkout must remain unavailable if any explicitly configured product price is malformed. */
export function hasCompleteValidPlanOffers(offers: readonly PlanOffer[]): boolean {
  return offers.length === BILLING_INTERVALS.length && offers.every((offer) => offer.plan === "PLUS" && offer.currency === "INR" && typeof offer.amountInr === "number" && offer.amountInr > 0);
}

export function formatOfferPrice(offer: PlanOffer): string {
  return offer.amountInr === null
    ? "Pricing will be announced"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: offer.currency, maximumFractionDigits: 0 }).format(offer.amountInr);
}
