import { Card, CardContent } from "@/components/ui/card";
import type { StudyActivitySummary } from "@/features/performance/types";

import { plural } from "./format";

/** Lightweight activity counts — no charts, no trends. */
export function StudyActivity({ activity }: { activity: StudyActivitySummary }) {
  return (
    <section aria-labelledby="activity-heading" className="space-y-3">
      <h2 id="activity-heading" className="text-lg font-semibold tracking-tight">
        Study activity
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-2 p-5">
            <h3 className="text-muted-foreground text-sm font-medium">Last 7 days</h3>
            <p className="text-2xl font-semibold tabular-nums">{plural(activity.activityLast7Days, "activity", "activities")}</p>
            <ul className="text-muted-foreground space-y-1 text-sm">
              <li>{plural(activity.quizzesCompletedLast7Days, "quiz", "quizzes")} completed</li>
              <li>{plural(activity.answersGeneratedLast7Days, "answer")} generated</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-5">
            <h3 className="text-muted-foreground text-sm font-medium">Last 30 days</h3>
            <p className="text-2xl font-semibold tabular-nums">{plural(activity.activityLast30Days, "activity", "activities")}</p>
            <p className="text-muted-foreground text-sm">
              {activity.lastActivityAt ? <>Last activity: {new Date(activity.lastActivityAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</> : "No activity recorded yet."}
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
