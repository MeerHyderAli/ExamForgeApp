import Link from "next/link";
import { Check, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatOfferPrice, type PlanOffer } from "@/lib/entitlements/pricing";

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

/** Informational only: no checkout, collection, payment provider or fake subscription state. */
export function PricingPage({ offers }: { offers: readonly PlanOffer[] }) {
  return (
    <div className="page-container max-w-5xl space-y-8 py-4 sm:py-8">
      <header className="mx-auto max-w-2xl space-y-3 text-center">
        <Badge variant="premium" className="mx-auto"><Sparkles aria-hidden /> Plans</Badge>
        <h1 className="text-page-title">Choose the access that fits your preparation</h1>
        <p className="text-muted-foreground">Free is available to every signed-in student. Plus defines additional access eligibility; purchasing is not available in this version.</p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <PlanCard title="Free" description="Core ExamForge access" features={FREE_FEATURES} badge="Available" />
        <PlanCard title="Plus" description="Additional access when a valid Plus entitlement is active" features={PLUS_FEATURES} badge="Planned" premium />
      </div>

      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <CardTitle className="text-base">Future Plus billing options</CardTitle>
          <CardDescription>Billing interval is commercial metadata only. Every option below maps to Plus; it does not change authorization rules.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-3" aria-label="Future Plus billing options">
            {offers.map((offer) => (
              <li key={offer.interval} className="rounded-lg border p-3">
                <p className="text-sm font-medium">{offer.interval[0] + offer.interval.slice(1).toLowerCase()}</p>
                <p className="text-muted-foreground mt-1 text-sm">{formatOfferPrice(offer)}</p>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-4 text-xs">Prices, if configured, are informational until a future billing implementation is reviewed and launched. No payment details are collected here.</p>
        </CardContent>
      </Card>

      <div className="flex justify-center">
        <Button asChild variant="outline"><Link href="/auth/login">Sign in to view your plan</Link></Button>
      </div>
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
