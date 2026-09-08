import { AlertTriangle, FileStack, FileText, ListChecks, ScrollText, Send } from "lucide-react";

import { StatCard, StatCardSkeleton } from "@/components/dashboard/stat-card";
import type { AdminDocumentStats } from "@/lib/data/documents";

/** Headline cards. `null` = unavailable → em dashes, never fake zeros. */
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Total Documents" value={v(stats?.total)} icon={FileStack} />
        <StatCard label="Syllabus" value={v(stats?.syllabus)} icon={ScrollText} />
        <StatCard label="Question Papers" value={v(stats?.pyq)} icon={FileText} />
        <StatCard label="Important Questions" value={v(stats?.importantQuestions)} icon={ListChecks} />
        <StatCard
          label="Published / Draft / Archived"
          value={stats ? `${stats.published} / ${stats.draft} / ${stats.archived}` : "—"}
          icon={Send}
        />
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}
