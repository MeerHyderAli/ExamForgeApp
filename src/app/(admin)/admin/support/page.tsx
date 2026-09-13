import type { Metadata } from "next";

import { SupportRequestFilters } from "@/components/support/support-request-filters";
import { AdminSupportRequestList } from "@/components/admin/support-request-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/features/admin/guards";
import { adminRequestFiltersSchema } from "@/features/support/schemas";
import { getAdminSupportStats, listAdminSupportRequests } from "@/lib/data/support-requests";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Support · Admin" };

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <Card variant="soft"><CardContent className="py-4"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></CardContent></Card>;
}

export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  await requireAdmin();
  const raw = await searchParams;
  const parsed = adminRequestFiltersSchema.safeParse({ type: first(raw.type), status: first(raw.status), priority: first(raw.priority) });
  const filters = parsed.success ? parsed.data : {};
  const db = await createClient();
  const [requests, stats] = await Promise.all([
    listAdminSupportRequests(db, { requestType: filters.type, status: filters.status, priority: filters.priority }).catch(() => null),
    getAdminSupportStats(db).catch(() => null),
  ]);
  const filtered = Boolean(filters.type || filters.status || filters.priority);

  return (
    <div className="space-y-6">
      <header className="space-y-1"><p className="text-primary text-xs font-semibold tracking-wide uppercase">Admin</p><h1 className="text-page-title">Support requests</h1><p className="text-muted-foreground">Review private in-app requests, set a lifecycle status and priority, and publish a student-visible response. Resource fulfillment remains in the separate document workflow.</p></header>
      {stats ? <section aria-label="Support request status summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Active" value={stats.active} /><Stat label="Open" value={stats.open} /><Stat label="Waiting for student" value={stats.waitingForStudent} /><Stat label="Resolved" value={stats.resolved} /></section> : null}
      <SupportRequestFilters initial={filters} admin />
      {requests === null ? <Alert variant="destructive"><AlertTitle>Support requests unavailable</AlertTitle><AlertDescription>We couldn&apos;t load the authorized support queue. Refresh and try again.</AlertDescription></Alert> : <AdminSupportRequestList requests={requests} filtered={filtered} />}
    </div>
  );
}
