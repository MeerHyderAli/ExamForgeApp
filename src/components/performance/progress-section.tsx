import Link from "next/link";
import { examPrepHref, quizHref } from "@/lib/navigation/academic-context";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PerformanceTrend, SubjectTrend, TrendSummary } from "@/features/performance/types";

import { TrendBadge } from "./trend-badge";
import { TrendChart } from "./trend-chart";
import { formatCountDelta, formatDelta, TREND_LABEL } from "./trend-format";
import { TrendWindowSelector } from "./trend-window-selector";

/** "Progress over time" — Phase 13. Every figure is read from the trend DTO. */
export function ProgressSection({ trend }: { trend: PerformanceTrend }) {
  const { overall, activity, window: w } = trend;
  const noCurrent = overall.currentQuizAttempts === 0;
  return (
    <section aria-labelledby="progress-heading" className="space-y-4" data-trend-window={w}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="progress-heading" className="text-lg font-semibold tracking-tight">
          Progress over time
        </h2>
        <TrendWindowSelector selected={w} />
      </div>

      {!trend.complete ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription>Your history is larger than we load at once, so trends for this window are marked insufficient rather than estimated.</AlertDescription>
        </Alert>
      ) : null}

      {!trend.hasQuizHistory ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h3 className="font-medium">Complete a quiz to start tracking your progress.</h3>
              <p className="text-muted-foreground text-sm">Trends compare your completed quizzes in the last {w} days with the {w} days before.</p>
            </div>
            <Button asChild className="shrink-0">
              <Link href="/quiz">Take a quiz</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="grid gap-6 p-5 sm:grid-cols-2">
              <div>
                <h3 className="text-muted-foreground text-sm font-medium">Accuracy</h3>
                {overall.currentAccuracy === null ? (
                  <p className="mt-1 text-2xl font-semibold">No activity in this period</p>
                ) : (
                  <p className="mt-1 text-3xl font-semibold tabular-nums" aria-label={`Current accuracy ${overall.currentAccuracy} percent`}>
                    {overall.previousAccuracy !== null ? <span className="text-muted-foreground text-xl font-medium">{overall.previousAccuracy}% → </span> : null}
                    {overall.currentAccuracy}%
                  </p>
                )}
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                  <TrendBadge trend={overall.trend} />
                  {overall.accuracyDelta !== null ? <span className="text-muted-foreground tabular-nums">{formatDelta(overall.accuracyDelta)}</span> : null}
                </p>
              </div>
              <div>
                <h3 className="text-muted-foreground text-sm font-medium">Practice</h3>
                <p className="mt-1 text-3xl font-semibold tabular-nums">
                  {activity.current.completedQuizzes} {activity.current.completedQuizzes === 1 ? "quiz" : "quizzes"}
                </p>
                <p className="text-muted-foreground mt-1 text-sm">{formatCountDelta(activity.current.completedQuizzes, activity.previous.completedQuizzes)}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <h3 className="font-medium">Accuracy over time</h3>
              {noCurrent ? <p className="text-muted-foreground text-sm">No activity in this period.</p> : null}
              <TrendChart points={trend.points} bucketDays={trend.bucketDays} />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-3 p-5">
                <h3 className="font-medium">Subject progress</h3>
                <SubjectTrendList subjects={trend.subjectTrends} />
              </CardContent>
            </Card>
            <div className="space-y-4">
              <Card>
                <CardContent className="space-y-3 p-5">
                  <h3 className="font-medium">What changed?</h3>
                  <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm" data-what-changed>
                    {whatChanged(trend).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-3 p-5">
                  <h3 className="font-medium">Practice activity</h3>
                  <ActivityTable trend={trend} />
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function SubjectTrendList({ subjects }: { subjects: readonly SubjectTrend[] }) {
  if (subjects.length === 0) return <p className="text-muted-foreground text-sm">No subjects listed for your semester.</p>;
  return (
    <ul className="divide-y">
      {subjects.map((s) => (
        <li key={s.subjectId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2" data-subject-trend={s.trend}>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{s.subjectName}</p>
            <p className="text-muted-foreground text-xs">{describe(s)}</p>
          </div>
          <div className="flex items-center gap-3">
            {s.trend === "declining" ? (
              <Link href={quizHref(s.subjectId)} className="text-primary text-xs underline-offset-4 hover:underline">
                Practice<span className="sr-only"> {s.subjectName}</span>
              </Link>
            ) : (
              <Link href={examPrepHref(s.subjectId)} className="text-primary text-xs underline-offset-4 hover:underline">
                Prepare<span className="sr-only"> {s.subjectName}</span>
              </Link>
            )}
            <TrendBadge trend={s.trend} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function describe(s: TrendSummary): string {
  if (s.currentAccuracy === null && s.previousAccuracy === null) return "No completed quizzes in either period";
  if (s.currentAccuracy === null) return `No activity this period · previously ${s.previousAccuracy}% over ${s.previousQuestions} questions`;
  if (s.previousAccuracy === null) return `${s.currentAccuracy}% over ${s.currentQuestions} questions · no previous period data`;
  return `${s.previousAccuracy}% → ${s.currentAccuracy}% (${formatDelta(s.accuracyDelta)}) · ${s.currentQuestions} questions`;
}

function ActivityTable({ trend }: { trend: PerformanceTrend }) {
  const rows: [string, number, number][] = [
    ["Completed quizzes", trend.activity.previous.completedQuizzes, trend.activity.current.completedQuizzes],
    ["Questions answered", trend.activity.previous.questionsAnswered, trend.activity.current.questionsAnswered],
    ["Generated answers", trend.activity.previous.generatedAnswers, trend.activity.current.generatedAnswers],
    ["Saved answers", trend.activity.previous.savedAnswers, trend.activity.current.savedAnswers],
  ];
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Practice activity, previous versus current {trend.window}-day period</caption>
      <thead>
        <tr className="text-muted-foreground text-left text-xs">
          <th scope="col" className="py-1 font-medium">
            Metric
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            Previous {trend.window}d
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            Current {trend.window}d
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, prev, cur]) => (
          <tr key={label} className="border-t">
            <th scope="row" className="py-1.5 text-left font-normal">
              {label}
            </th>
            <td className="py-1.5 text-right tabular-nums">{prev}</td>
            <td className="py-1.5 text-right font-medium tabular-nums">{cur}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Neutral, factual sentences derived only from DTO values. */
export function whatChanged(t: PerformanceTrend): string[] {
  const o = t.overall;
  const w = t.window;
  const lines: string[] = [];
  if (!t.complete) lines.push("Your full history could not be loaded, so accuracy trends are not classified for this window.");
  else if (o.trend === "improving") lines.push(`Your quiz accuracy increased by ${o.accuracyDelta} percentage points compared with the previous ${w}-day period.`);
  else if (o.trend === "declining") lines.push(`Your quiz accuracy is ${Math.abs(o.accuracyDelta ?? 0)} percentage points lower than in the previous ${w}-day period.`);
  else if (o.trend === "stable") lines.push(`Your quiz accuracy is about the same as in the previous ${w}-day period (${formatDelta(o.accuracyDelta)}).`);
  else if (o.currentAccuracy !== null && o.previousAccuracy === null) lines.push(`There is no completed quiz in the previous ${w}-day period, so there is nothing to compare against yet.`);
  else if (o.currentAccuracy === null && o.previousAccuracy !== null) lines.push(`No quiz was completed in the last ${w} days. Your previous-period accuracy was ${o.previousAccuracy}%.`);
  else lines.push("Not enough completed quiz questions in both periods to classify a trend.");

  const cq = t.activity.current.completedQuizzes;
  const pq = t.activity.previous.completedQuizzes;
  if (cq > pq) lines.push(`You completed more quizzes than in the previous period (${pq} → ${cq}). Practice volume and accuracy are tracked separately.`);
  else if (cq < pq) lines.push(`You completed fewer quizzes than in the previous period (${pq} → ${cq}).`);
  else lines.push(`You completed the same number of quizzes as in the previous period (${cq}).`);

  if (t.improvingSubjects.length > 0) lines.push(`Strongest improvement: ${t.improvingSubjects[0].subjectName} (${formatDelta(t.improvingSubjects[0].accuracyDelta)}).`);
  if (t.decliningSubjects.length > 0) lines.push(`Needs attention: ${t.decliningSubjects[0].subjectName} (${formatDelta(t.decliningSubjects[0].accuracyDelta)}).`);
  if (t.improvingModules.length > 0) lines.push(`Module with the largest gain: Module ${t.improvingModules[0].moduleNumber ?? "?"} — ${t.improvingModules[0].moduleName} (${t.improvingModules[0].subjectName}).`);
  if (t.decliningModules.length > 0) lines.push(`Module with the largest drop: Module ${t.decliningModules[0].moduleNumber ?? "?"} — ${t.decliningModules[0].moduleName} (${t.decliningModules[0].subjectName}).`);
  return lines;
}

export { TREND_LABEL };
