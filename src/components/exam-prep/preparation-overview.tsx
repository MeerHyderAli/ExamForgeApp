import { Card, CardContent } from "@/components/ui/card";
import { formatAccuracy } from "@/components/performance/format";
import { PerformanceStatusBadge } from "@/components/performance/performance-status-badge";
import { TrendBadge } from "@/components/performance/trend-badge";
import { PriorityBadge } from "@/components/study-planner/priority-badge";
import type { ExamPrepOverview } from "@/features/exam-prep/types";

/** A. Preparation overview — selected scope + factual figures from existing DTOs. */
export function PreparationOverview({
  overview,
}: {
  overview: ExamPrepOverview;
}) {
  const hasNumbers = overview.status !== null;
  return (
    <section
      aria-labelledby="exam-prep-overview-heading"
      data-exam-prep-section="overview"
    >
      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Preparing
            </p>
            <h2
              id="exam-prep-overview-heading"
              className="text-xl font-semibold tracking-tight sm:text-2xl"
            >
              {overview.subjectName}
              {overview.subjectCode ? (
                <span className="text-muted-foreground ml-2 text-base font-normal">
                  {overview.subjectCode}
                </span>
              ) : null}
            </h2>
            <p className="font-medium">{overview.moduleLabel}</p>
            <p className="text-muted-foreground text-sm">{overview.summary}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Accuracy</dt>
              <dd className="text-lg font-semibold">
                {formatAccuracy(overview.accuracy)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Questions answered</dt>
              <dd className="text-lg font-semibold">
                {hasNumbers ? overview.questionsAttempted : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1">
                {overview.status ? (
                  <PerformanceStatusBadge status={overview.status} />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Trend (30 days)</dt>
              <dd className="mt-1">
                {overview.trend ? (
                  <TrendBadge trend={overview.trend} />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </dd>
            </div>
          </dl>
          {overview.priority ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Study plan priority</span>
              <PriorityBadge priority={overview.priority} />
            </p>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
