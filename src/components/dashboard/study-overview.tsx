import { Bookmark, ListChecks, MessageSquareText } from "lucide-react";

import type { DashboardStats } from "@/lib/data/dashboard";

import { StatCard, StatCardSkeleton } from "./stat-card";

/**
 * Three headline counters. When `stats` is null (query failed / tables not
 * deployed yet) the cards show an em dash rather than a fake zero.
 */
export function StudyOverview({ stats }: { stats: DashboardStats | null }) {
  const v = (n: number | undefined) => (n === undefined ? "—" : n);
  return (
    <section aria-labelledby="overview-heading" className="space-y-3">
      <h2 id="overview-heading" className="text-lg font-semibold tracking-tight">
        Study overview
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Answers generated" value={v(stats?.answersGenerated)} icon={MessageSquareText} />
        <StatCard label="Quizzes completed" value={v(stats?.quizzesCompleted)} icon={ListChecks} />
        <StatCard label="Saved answers" value={v(stats?.savedAnswers)} icon={Bookmark} />
      </div>
      {stats === null ? (
        <p className="text-muted-foreground text-xs">
          Your study stats will appear here once available.
        </p>
      ) : null}
    </section>
  );
}

export function StudyOverviewSkeleton() {
  return (
    <section aria-labelledby="overview-heading" className="space-y-3" aria-busy="true">
      <h2 id="overview-heading" className="text-lg font-semibold tracking-tight">
        Study overview
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
    </section>
  );
}
