import type { Metadata } from "next";

import { PricingPage } from "@/components/entitlements/pricing-page";
import { getPlanOffers } from "@/lib/entitlements/pricing";

export const metadata: Metadata = { title: "Plans" };

/** Public, informational plan comparison. There is intentionally no checkout. */
export default function PricingRoute() {
  return <PricingPage offers={getPlanOffers()} />;
}
