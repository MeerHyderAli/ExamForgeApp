import { CheckSquare, ClipboardCheck, Layers, Timer } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { RECENT_WINDOW_DAYS } from "@/features/study-progress/constants";
import type { ProgressTotals } from "@/features/study-progress/types";

/** Counts with a defined meaning only (see HANDOFF §16). Not vanity metrics. */
export function ProgressSummary({ totals }: { totals: ProgressTotals }) {
  const items = [
    { icon: CheckSquare, label: "Study tasks completed", value: totals.tasksCompleted },
    { icon: ClipboardCheck, label: "Quizzes completed", value: totals.quizzesCompleted },
    { icon: Timer, label: "Exams completed", value: totals.examsCompleted },
    { icon: Layers, label: `Modules with activity (${RECENT_WINDOW_DAYS} days)`, value: totals.modulesWithRecentActivity },
  ];
  return (
    <section aria-labelledby="summary-heading" className="space-y-3">
      <h2 id="summary-heading" className="text-lg font-semibold tracking-tight">
        Summary
      </h2>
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
