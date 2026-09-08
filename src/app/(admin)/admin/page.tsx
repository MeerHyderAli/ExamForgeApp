import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminStats, AdminStatsSkeleton } from "@/components/admin/admin-stats";
import { RecentDocuments, RecentDocumentsSkeleton } from "@/components/admin/recent-documents";
import { StorageNotice } from "@/components/admin/storage-notice";
import { requireAdmin } from "@/features/admin/guards";
import { getAdminDocumentStats, listRecentDocuments } from "@/lib/data/documents";
import { getStorageStatus } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin" };

/**
 * /admin — intentionally simple overview. Stats and the recent list stream
 * behind their own Suspense boundaries and each degrades to an
 * "unavailable" state on failure (Phase 5 philosophy: never fabricate zeros).
 */
export default async function AdminDashboardPage() {
  await requireAdmin();
  const storageStatus = getStorageStatus();

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Admin dashboard</h1>
        <p className="text-muted-foreground">Academic source documents: semester syllabi, question papers and important-questions material.</p>
      </header>

      <StorageNotice status={storageStatus} />

      <Suspense fallback={<AdminStatsSkeleton />}>
        <StatsSection />
      </Suspense>

      <Suspense fallback={<RecentDocumentsSkeleton />}>
        <RecentSection />
      </Suspense>
    </div>
  );
}

async function StatsSection() {
  const supabase = await createClient();
  const stats = await getAdminDocumentStats(supabase).catch(() => null);
  return <AdminStats stats={stats} />;
}

async function RecentSection() {
  const supabase = await createClient();
  const documents = await listRecentDocuments(supabase, 5).catch(() => null);
  return <RecentDocuments documents={documents} />;
}
