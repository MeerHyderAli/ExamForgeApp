import { Card, CardContent } from "@/components/ui/card";
import type { PerformanceOverview as Overview } from "@/features/performance/types";

/** Hero: overall accuracy (or an explicit "no data" state) + three key counts. */
export function PerformanceOverview({ overview }: { overview: Overview }) {
  const hasAccuracy = overview.overallAccuracy !== null;
  return (
    <section aria-labelledby="overall-heading">
      <Card>
        <CardContent className="grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-10">
          <div className="text-center sm:text-left">
            <h2 id="overall-heading" className="text-muted-foreground text-sm font-medium">
              Overall Performance
            </h2>
            {hasAccuracy ? (
              <>
                <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums" aria-label={`Overall quiz accuracy: ${overview.overallAccuracy} percent`}>
                  {overview.overallAccuracy}%
                </p>
                <p className="text-muted-foreground text-sm">Quiz accuracy</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-3xl font-semibold tracking-tight">No quiz data yet</p>
                <p className="text-muted-foreground text-sm">Complete a quiz to see your accuracy.</p>
              </>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-4 text-center sm:text-left">
            <Metric label="Questions attempted" value={overview.totalQuestionsAttempted} />
            <Metric label="Quiz attempts" value={overview.totalQuizAttempts} />
            <Metric label="Quizzes completed" value={overview.completedQuizAttempts} />
          </dl>
        </CardContent>
      </Card>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs sm:text-sm">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
