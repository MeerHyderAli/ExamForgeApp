import { z } from "zod";

import type { Plan } from "@/types/entitlements";

/**
 * Presentation-only offer metadata. It is intentionally kept outside the
 * entitlement resolver: changing a price or billing interval can never grant
 * access. No offer is purchasable until the Phase 27 billing work exists.
 */
export const BILLING_INTERVALS = ["MONTHLY", "SEMESTER", "ANNUAL"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export interface PlanOffer {
  plan: Plan;
  interval: BillingInterval;
  currency: "INR";
  /** null means a price has not been configured/published. */
  amountInr: number | null;
}

const price = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().positive().max(1_000_000).optional()
);
const pricingEnvSchema = z.object({
  EXAMFORGE_PLUS_MONTHLY_PRICE_INR: price,
  EXAMFORGE_PLUS_SEMESTER_PRICE_INR: price,
  EXAMFORGE_PLUS_ANNUAL_PRICE_INR: price,
});

export type PricingEnv = Partial<Record<keyof z.input<typeof pricingEnvSchema>, string | undefined>>;

function readPricingEnv(): PricingEnv {
  return {
    EXAMFORGE_PLUS_MONTHLY_PRICE_INR: process.env.EXAMFORGE_PLUS_MONTHLY_PRICE_INR,
    EXAMFORGE_PLUS_SEMESTER_PRICE_INR: process.env.EXAMFORGE_PLUS_SEMESTER_PRICE_INR,
    EXAMFORGE_PLUS_ANNUAL_PRICE_INR: process.env.EXAMFORGE_PLUS_ANNUAL_PRICE_INR,
  };
}

/** Returns safe offer metadata. Invalid/unset values are unpublished, never guessed. */
export function getPlanOffers(env: PricingEnv = readPricingEnv()): readonly PlanOffer[] {
  const parsed = pricingEnvSchema.safeParse(env);
  const values = parsed.success ? parsed.data : {};
  return [
    { plan: "PLUS", interval: "MONTHLY", currency: "INR", amountInr: values.EXAMFORGE_PLUS_MONTHLY_PRICE_INR ?? null },
    { plan: "PLUS", interval: "SEMESTER", currency: "INR", amountInr: values.EXAMFORGE_PLUS_SEMESTER_PRICE_INR ?? null },
    { plan: "PLUS", interval: "ANNUAL", currency: "INR", amountInr: values.EXAMFORGE_PLUS_ANNUAL_PRICE_INR ?? null },
  ];
}

export function formatOfferPrice(offer: PlanOffer): string {
  return offer.amountInr === null
    ? "Pricing will be announced"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: offer.currency, maximumFractionDigits: 0 }).format(offer.amountInr);
}
