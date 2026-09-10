import Link from "next/link";
import { ArrowRight, LineChart } from "lucide-react";

import { formatAccuracy } from "@/components/performance/format";
import { PerformanceStatusBadge } from "@/components/performance/performance-status-badge";
import { TrendBadge } from "@/components/performance/trend-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  PERFORMANCE_HREF,
  quizHref,
  studyPlanHref,
} from "@/features/exam-prep/links";
import type {
  ExamPrepPerformance,
  ExamPrepSelection,
} from "@/features/exam-prep/types";

/** E. Your progress — Phase 12A/13 figures for the selection; never recomputed here. */
export function PreparationProgress({
  performance: p,
  selection,
}: {
  performance: ExamPrepPerformance;
  selection: ExamPrepSelection;
}) {
  const focus = selection.module ? p.module : p.subject;
  const trend = selection.module ? p.moduleTrend : p.subjectTrend;
  const noData = !p.available || !focus || focus.questionsAttempted === 0;
  return (
    <section
      aria-labelledby="exam-prep-progress-heading"
      data-exam-prep-section="progress"
    >
      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="bg-violet-500/10 text-violet-600 dark:text-violet-400 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <LineChart className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-3">
              <h2
                id="exam-prep-progress-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Your progress
              </h2>
              {!p.available ? (
                <p className="text-muted-foreground text-sm">
                  Performance data couldn&apos;t be loaded right now.
                </p>
              ) : noData ? (
                <p className="text-muted-foreground text-sm">
                  No performance data yet. Complete a quiz to start tracking
                  your performance.
                </p>
              ) : (
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">Accuracy</dt>
                    <dd className="text-lg font-semibold">
                      {formatAccuracy(focus.accuracy)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Questions</dt>
                    <dd className="text-lg font-semibold">
                      {focus.questionsAttempted}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Status</dt>
                    <dd className="mt-1">
                      <PerformanceStatusBadge status={focus.status} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Trend (30 days)</dt>
                    <dd className="mt-1">
                      {trend ? (
                        <TrendBadge trend={trend.trend} />
                      ) : (
                        <span className="text-muted-foreground">
                          {selection.module ? "No significant change" : "—"}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
              {!selection.module &&
              p.subject &&
              p.subject.modules.length > 0 &&
              !noData ? (
                <ul className="divide-y rounded-lg border text-sm">
                  {p.subject.modules.map((m) => (
                    <li
                      key={m.moduleId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span>
                        {m.moduleNumber !== null
                          ? `Module ${m.moduleNumber} — `
                          : ""}
                        {m.moduleName}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums">
                          {formatAccuracy(m.accuracy)}
                        </span>
                        <PerformanceStatusBadge status={m.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {noData && p.available ? (
              <Button asChild>
                <Link href={quizHref(selection.subject?.id, selection.module?.id)}>Start a quiz</Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={PERFORMANCE_HREF}>
                Open Performance
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href={studyPlanHref(selection.subject?.id, selection.module?.id)}>Open Study Plan</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
