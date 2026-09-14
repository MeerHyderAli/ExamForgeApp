import Link from "next/link";
import { Check, Sparkles } from "lucide-react";

import { RazorpayCheckout } from "@/components/entitlements/razorpay-checkout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatOfferPrice, type PlanOffer } from "@/lib/entitlements/pricing";
import type { SubscriptionSummary } from "@/types";

const FREE_FEATURES = [
  "Core Student Corner resources",
  "Existing daily AI answer and quiz limits",
  "In-app support and resource requests",
  "Exam simulation through the shared quiz limit",
];
const PLUS_FEATURES = [
  "Premium Student Corner resources",
  "Higher or unlimited AI limits where configured",
  "Resource-on-demand and priority request eligibility",
  "Priority support and advanced analytics eligibility",
  "No ads when an ad provider is introduced",
];

export interface PricingPageProps {
  offers: readonly PlanOffer[];
  /** Present only when complete Razorpay Test Mode + protected DB mutation setup exists. */
  razorpayKeyId: string | null;
  isSignedIn: boolean;
  subscription: SubscriptionSummary | null;
}

/** Pricing/product presentation. Checkout gets only a public Test Mode key and server-selected offer data. */
export function PricingPage({ offers, razorpayKeyId, isSignedIn, subscription }: PricingPageProps) {
  const isExisting = subscription?.status === "ACTIVE" || subscription?.status === "TRIALING" || subscription?.status === "PAST_DUE" || subscription?.status === "PAUSED";
  return (
    <div className="page-container max-w-5xl space-y-8 py-4 sm:py-8">
      <header className="mx-auto max-w-2xl space-y-3 text-center">
        <Badge variant="premium" className="mx-auto"><Sparkles aria-hidden /> Plans</Badge>
        <h1 className="text-page-title">Choose the access that fits your preparation</h1>
        <p className="text-muted-foreground">Free is available to every signed-in student. Plus access is granted only after server verification and a current subscription lifecycle state.</p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <PlanCard title="Free" description="Core ExamForge access" features={FREE_FEATURES} badge="Available" />
        <PlanCard title="Plus" description="Additional access when a valid Plus entitlement is active" features={PLUS_FEATURES} badge={isExisting ? "Current subscription" : "Razorpay Test Mode"} premium />
      </div>

      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <CardTitle className="text-base">Plus billing options</CardTitle>
          <CardDescription>Every billing option maps to Plus. Price and interval are provider product metadata, never feature authorization inputs.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-4 sm:grid-cols-3" aria-label="Plus billing options">
            {offers.map((offer) => (
              <li key={offer.interval} className="space-y-3 rounded-lg border p-3">
                <div><p className="text-sm font-medium">{offer.interval[0] + offer.interval.slice(1).toLowerCase()}</p><p className="text-muted-foreground mt-1 text-sm">{formatOfferPrice(offer)}</p></div>
                {isExisting ? (
                  <Button asChild size="sm" variant="outline" fullWidth><Link href="/profile">Manage subscription</Link></Button>
                ) : !isSignedIn ? (
                  <Button asChild size="sm" variant="outline" fullWidth><Link href="/auth/login?next=%2Fplans">Sign in to upgrade</Link></Button>
                ) : razorpayKeyId ? (
                  <RazorpayCheckout keyId={razorpayKeyId} interval={offer.interval} />
                ) : (
                  <p className="text-muted-foreground text-xs">Secure Test Mode checkout is not configured yet. Free access remains available.</p>
                )}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-4 text-xs">Phase 27 supports Razorpay Test Mode only. A successful-looking browser callback never changes access until the server verifies its signature and the provider subscription.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function PlanCard({ title, description, features, badge, premium = false }: { title: string; description: string; features: readonly string[]; badge: string; premium?: boolean }) {
  return (
    <Card className={premium ? "border-warning/50 bg-gradient-to-br from-warning-soft/40 to-card" : undefined}>
      <CardHeader>
        <div className="flex items-center justify-between gap-2"><CardTitle>{title}</CardTitle><Badge variant={premium ? "premium" : "secondary"}>{badge}</Badge></div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3 text-sm">
          {features.map((feature) => <li key={feature} className="flex gap-2"><Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />{feature}</li>)}
        </ul>
      </CardContent>
    </Card>
  );
}
