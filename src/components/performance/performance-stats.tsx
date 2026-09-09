import { BookOpenCheck, Bookmark, CheckCircle2, ListChecks, MessageSquareText } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";
import type { PerformanceOverview } from "@/features/performance/types";

/** Quick statistics — reuses the dashboard StatCard. */
export function PerformanceStats({ overview }: { overview: PerformanceOverview }) {
  return (
    <section aria-labelledby="stats-heading" className="space-y-3">
      <h2 id="stats-heading" className="text-lg font-semibold tracking-tight">
        Study statistics
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Correct answers" value={overview.totalCorrectAnswers} icon={CheckCircle2} />
        <StatCard label="Incorrect answers" value={overview.totalIncorrectAnswers} icon={ListChecks} />
        <StatCard label="Generated answers" value={overview.answersGenerated} icon={MessageSquareText} />
        <StatCard label="Saved answers" value={overview.savedAnswers} icon={Bookmark} />
        <StatCard label="Active subjects" value={overview.activeSubjects} icon={BookOpenCheck} />
      </div>
    </section>
  );
}
