import { CheckSquare, ClipboardCheck, Flame, Layers, Timer } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { RECENT_WINDOW_DAYS } from "@/features/study-progress/constants";
import type { ProgressTotals } from "@/features/study-progress/types";

/** Counts with a defined meaning only (see HANDOFF §16). Not vanity metrics. */
/**
 * Study streak placeholder (Phase 21, UI only): consecutive active days counted
 * backwards from the most recent day in the loaded window. Not persisted and
 * not a backend metric — labelled as such.
 */
export function studyStreakFromDays(dates: readonly string[]): number {
  const sorted = [...new Set(dates)].sort().reverse();
  if (sorted.length === 0) return 0;
  let streak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(`${sorted[i - 1]}T00:00:00Z`);
    const cur = Date.parse(`${sorted[i]}T00:00:00Z`);
    if (prev - cur === 86_400_000) streak++;
    else break;
  }
  return streak;
}

export function ProgressSummary({ totals, activeDates = [] }: { totals: ProgressTotals; activeDates?: readonly string[] }) {
  const streak = studyStreakFromDays(activeDates);
  const items = [
    { icon: CheckSquare, label: "Study tasks completed", value: totals.tasksCompleted },
    { icon: ClipboardCheck, label: "Quizzes completed", value: totals.quizzesCompleted },
    { icon: Timer, label: "Exams completed", value: totals.examsCompleted },
    { icon: Layers, label: `Modules with activity (${RECENT_WINDOW_DAYS} days)`, value: totals.modulesWithRecentActivity },
  ];
  return (
    <section aria-labelledby="summary-heading" className="space-y-3">
      <h2 id="summary-heading" className="text-section-title">
        Summary
      </h2>
      <Card variant="soft" data-study-streak={streak}>
        <CardContent className="flex items-center gap-4 p-4">
          <span className="bg-warning-soft text-warning flex size-11 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
            <Flame className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-card-title tabular-nums">
              {streak} day{streak === 1 ? "" : "s"} <span className="text-muted-foreground font-normal">study streak</span>
            </p>
            <p className="text-caption">Consecutive days with a completed quiz, exam or task in this view. Preview — streaks aren&apos;t saved yet.</p>
          </div>
        </CardContent>
      </Card>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(({ icon: Icon, label, value }) => (
          <Card key={label}>
            <CardContent className="p-4">
              <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Icon className="size-4" aria-hidden />
                {label}
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
            </CardContent>
          </Card>
        ))}
      </dl>
    </section>
  );
}
