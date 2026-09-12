import { Card, CardContent } from "@/components/ui/card";
import type { StudyPlanSummary as Summary } from "@/features/study-planner/types";

const FRAMING: Record<Summary["state"], { title: string; body: string }> = {
  no_activity: { title: "No activity yet", body: "Your plan will appear after your first quiz or answer." },
  partial: { title: "Partial coverage", body: "Some modules have quiz data; the ones you haven't attempted are prioritised so nothing is left blind." },
  strong: { title: "You're in good shape", body: "Every subject is classified strong. The plan focuses on keeping it that way with light revision." },
  active: { title: "Focused plan", body: "Ordered by how much each module needs attention right now." },
  no_tasks: { title: "Nothing urgent", body: "No specific task could be generated from your current data." },
};

/** One-line framing + counts. Text only, no charts. */
export function StudyPlanSummaryCard({ summary }: { summary: Summary }) {
  const f = FRAMING[summary.state];
  return (
    <Card data-plan-state={summary.state}>
      <CardContent className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="space-y-1">
          <h2 className="font-medium">{f.title}</h2>
          <p className="text-muted-foreground text-sm">{f.body}</p>
        </div>
        <dl className="grid grid-cols-3 gap-4 text-center sm:text-right">
          <div>
            <dt className="text-muted-foreground text-xs">Tasks</dt>
            <dd className="text-xl font-semibold tabular-nums">{summary.totalTasks}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Weak modules</dt>
            <dd className="text-xl font-semibold tabular-nums">{summary.modulesNeedingImprovement}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Not attempted</dt>
            <dd className="text-xl font-semibold tabular-nums">{summary.modulesNotAttempted}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
