import Link from "next/link";
import { CalendarClock, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { EntitlementSnapshot, SubscriptionSummary } from "@/types";

const STATUS_LABEL: Record<SubscriptionSummary["status"], string> = {
  TRIALING: "Trialing",
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
  PAUSED: "Paused",
};

/** Account-only plan/status display. It never creates, changes or guesses billing state. */
export function PlanStatus({ entitlements, subscription }: { entitlements: EntitlementSnapshot; subscription: SubscriptionSummary | null }) {
  const plus = entitlements.plan === "PLUS";
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Plan &amp; access</CardTitle>
            <CardDescription>Your current feature access, resolved securely on the server.</CardDescription>
          </div>
          <Badge variant={plus ? "premium" : "secondary"}>{plus ? "Plus" : "Free"}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {subscription ? (
          <div className="rounded-lg border p-3" data-subscription-status={subscription.status}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Subscription status</p>
              <Badge variant={subscription.status === "ACTIVE" || subscription.status === "TRIALING" ? "success" : "muted"}>
                {STATUS_LABEL[subscription.status]}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1.5 flex items-start gap-2 text-xs">
              <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {subscription.cancelAtPeriodEnd
                ? `Access is scheduled to end ${formatDate(subscription.endsAt)}.`
                : `Current period ends ${formatDate(subscription.endsAt)}.`}
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground">No subscription record is currently available. Your Free plan remains active.</p>
        )}
        <p className="text-muted-foreground text-xs">
          {plus
            ? "Plus features are active for your current entitlement period."
            : "Free features remain available. Plan information is provided without a checkout in this version."}
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href="/plans">
            <Sparkles aria-hidden />
            View plans
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
