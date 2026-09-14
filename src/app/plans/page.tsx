import type { Metadata } from "next";

import { PricingPage } from "@/components/entitlements/pricing-page";
import { isBillingMutationConfigured } from "@/lib/data/billing";
import { getMySubscriptionSummary } from "@/lib/entitlements";
import { getPlanOffers, hasCompleteValidPlanOffers } from "@/lib/entitlements/pricing";
import { getRazorpayPublicConfig } from "@/lib/payments/razorpay";
import { createClient } from "@/lib/supabase/server";
import type { SubscriptionSummary } from "@/types";

export const metadata: Metadata = { title: "Plans" };
export const dynamic = "force-dynamic";

/** Public pricing; only signed-in/onboarded server actions may create checkout. */
export default async function PlansPage() {
  const offers = getPlanOffers();
  const publicRazorpay = getRazorpayPublicConfig();
  let isSignedIn = false;
  let subscription: SubscriptionSummary | null = null;
  let billingReady = false;
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    isSignedIn = Boolean(user);
    if (user) subscription = await getMySubscriptionSummary(db);
    billingReady = Boolean(publicRazorpay) && hasCompleteValidPlanOffers(offers) && await isBillingMutationConfigured(db);
  } catch {
    // The informational route deliberately remains usable before Supabase or
    // Razorpay is configured. It never pretends a checkout is available.
  }
  return <PricingPage offers={offers} razorpayKeyId={billingReady ? publicRazorpay?.keyId ?? null : null} isSignedIn={isSignedIn} subscription={subscription} />;
}
