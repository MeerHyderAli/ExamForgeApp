import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/features/admin/guards";
import { listAdminBillingSubscriptions } from "@/lib/data/billing";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Billing · Admin" };

export default async function AdminBillingPage() {
  await requireAdmin();
  const db = await createClient();
  const subscriptions = await listAdminBillingSubscriptions(db).catch(() => null);

  return (
    <div className="space-y-6">
      <header className="space-y-1"><p className="text-primary text-xs font-semibold tracking-wide uppercase">Admin</p><h1 className="text-page-title">Billing diagnostics</h1><p className="text-muted-foreground">Read-only Razorpay lifecycle records for diagnosis. This page cannot grant, change, or cancel access.</p></header>
      {subscriptions === null ? <Card><CardContent className="text-destructive py-5 text-sm">Billing records are unavailable. Refresh and try again.</CardContent></Card> : subscriptions.length === 0 ? <Card><CardContent className="text-muted-foreground py-8 text-center text-sm">No subscription records yet.</CardContent></Card> : (
        <Card className="overflow-hidden"><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[960px] text-left text-sm"><thead className="bg-muted/60 text-muted-foreground text-xs"><tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Plan / offer</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Provider reference</th><th className="px-4 py-3">Period</th><th className="px-4 py-3">Last event</th></tr></thead><tbody>
            {subscriptions.map((subscription) => <tr key={subscription.id} className="border-t align-top"><td className="px-4 py-3"><p className="font-medium">{subscription.user_name ?? "Student"}</p><p className="text-muted-foreground text-xs">{subscription.user_email ?? subscription.user_id}</p></td><td className="px-4 py-3"><p>{subscription.plan}</p><p className="text-muted-foreground text-xs">{subscription.billing_interval ?? "Legacy / unknown"}</p></td><td className="px-4 py-3"><Badge variant={subscription.status === "ACTIVE" || subscription.status === "TRIALING" ? "success" : "muted"}>{subscription.status}</Badge><p className="text-muted-foreground mt-1 text-xs">Provider: {subscription.provider_status ?? "unknown"}</p></td><td className="px-4 py-3 font-mono text-xs"><p>{subscription.provider}</p><p className="text-muted-foreground mt-1">{subscription.provider_subscription_id}</p><p className="text-muted-foreground mt-1">{subscription.provider_plan_id ?? "—"}</p></td><td className="px-4 py-3 text-xs"><p>Start: {formatDate(subscription.starts_at)}</p><p className="mt-1">End: {formatDate(subscription.ends_at)}</p><p className="text-muted-foreground mt-1">{subscription.cancel_at_period_end ? "Cancellation scheduled" : "Not scheduled"}</p></td><td className="px-4 py-3 text-xs"><p className="font-mono">{subscription.last_provider_event_id ?? "—"}</p><p className="text-muted-foreground mt-1">{subscription.last_provider_event_at ? formatDate(subscription.last_provider_event_at) : "No provider event"}</p></td></tr>)}
          </tbody></table>
        </CardContent></Card>
      )}
    </div>
  );
}
