import { AlertTriangle, FileStack, FileText, ScrollText } from "lucide-react";

import { StatCard, StatCardSkeleton } from "@/components/dashboard/stat-card";
import type { AdminDocumentStats } from "@/lib/data/documents";

/** Four headline cards. `null` = unavailable → em dashes, never fake zeros. */
export function AdminStats({ stats }: { stats: AdminDocumentStats | null }) {
  const v = (n: number | undefined) => (stats ? (n ?? 0) : "—");
  return (
    <section aria-labelledby="admin-stats-heading" className="space-y-3">
      <h2 id="admin-stats-heading" className="text-lg font-semibold tracking-tight">
        Document overview
      </h2>
      {!stats && (
        <p role="status" className="text-muted-foreground text-sm">
          Statistics are currently unavailable.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Documents" value={v(stats?.total)} icon={FileStack} />
        <StatCard label="Syllabus Documents" value={v(stats?.syllabus)} icon={ScrollText} />
        <StatCard label="Question Papers" value={v(stats?.questionPapers)} icon={FileText} />
        <StatCard
          label="Processing / Failed"
          value={stats ? `${stats.processing} / ${stats.failed}` : "—"}
          icon={AlertTriangle}
        />
      </div>
    </section>
  );
}

export function AdminStatsSkeleton() {
  return (
    <section aria-busy="true" className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">Document overview</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}
