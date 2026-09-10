import Link from "next/link";
import { examPrepHref, importantQuestionsHref, quizHref, studyPlanHref } from "@/lib/navigation/academic-context";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TREND_MIN_QUESTIONS } from "@/features/performance/constants";
import type { ModuleTrend, PerformanceTrend, SubjectTrend, TrendSummary } from "@/features/performance/types";

import { TrendBadge } from "./trend-badge";
import { TrendChart } from "./trend-chart";
import { formatCountDelta, formatDelta, TREND_LABEL } from "./trend-format";
import { TrendWindowSelector } from "./trend-window-selector";

/**
 * "Progress over time" — Phase 13; Phase 18 added the 90-day window, the
 * history summary card, per-bucket sample hints and the per-subject module
 * breakdown. Every figure is read from the trend DTO.
 */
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
              <h3 className="font-medium">No performance history yet.</h3>
              <p className="text-muted-foreground text-sm">Complete a quiz to start building your performance history. Trends compare your completed quizzes in the last {w} days with the {w} days before.</p>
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
                <h3 className="text-muted-foreground text-sm font-medium">Accuracy — last {w} days</h3>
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

          <HistorySummary trend={trend} />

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
                <p className="text-muted-foreground text-xs">Last {w} days versus the {w} days before. Expand a subject to see its modules.</p>
                <SubjectTrendList subjects={trend.subjectTrends} modules={trend.moduleTrends} />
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

/** Phase 18 — concise long-term summary for the selected window. */
function HistorySummary({ trend }: { trend: PerformanceTrend }) {
  const o = trend.overall;
  const w = trend.window;
  const cells: [string, string][] = [
    [`${w}-day accuracy`, o.currentAccuracy === null ? "No data" : `${o.currentAccuracy}%`],
    [`Previous ${w}-day accuracy`, o.previousAccuracy === null ? "No data" : `${o.previousAccuracy}%`],
    ["Change", formatDelta(o.accuracyDelta)],
    ["Questions", String(o.currentQuestions)],
    ["Completed quizzes", String(o.currentQuizAttempts)],
  ];
  const lowSample = o.currentQuestions > 0 && o.currentQuestions < TREND_MIN_QUESTIONS;
  return (
    <Card>
      <CardContent className="space-y-3 p-5" data-history-summary={w}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Performance history — last {w} days</h3>
          <p className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Overall trend:</span>
            <TrendBadge trend={o.trend} />
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
          {cells.map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground text-xs">{k}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {lowSample ? (
          <p className="text-muted-foreground text-xs" data-low-sample>
            Based on {o.currentQuizAttempts === 1 ? "1 completed quiz" : `${o.currentQuizAttempts} completed quizzes`} · {o.currentQuestions} {o.currentQuestions === 1 ? "question" : "questions"} — too little data to classify a trend.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SubjectTrendList({ subjects, modules }: { subjects: readonly SubjectTrend[]; modules: readonly ModuleTrend[] }) {
  if (subjects.length === 0) return <p className="text-muted-foreground text-sm">No subjects listed for your semester.</p>;
  return (
    <ul className="divide-y">
      {subjects.map((s) => {
        const own = modules.filter((m) => m.subjectId === s.subjectId);
        return (
          <li key={s.subjectId} className="py-2" data-subject-trend={s.trend}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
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
            </div>
            {own.length > 0 ? (
              <details className="mt-1">
                <summary className="text-muted-foreground cursor-pointer text-xs underline-offset-4 hover:underline">
                  Modules ({own.length})<span className="sr-only"> for {s.subjectName}</span>
                </summary>
                <ul className="mt-1 space-y-2 border-l pl-3" aria-label={`Module progress for ${s.subjectName}`}>
                  {own.map((m) => (
                    <ModuleTrendRow key={m.moduleId} m={m} />
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ModuleTrendRow({ m }: { m: ModuleTrend }) {
  const name = m.moduleNumber !== null ? `Module ${m.moduleNumber} — ${m.moduleName}` : m.moduleName;
  const full = `${m.subjectName} — ${name}`;
  return (
    <li className="space-y-1" data-module-trend={m.trend}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium">{name}</p>
          <p className="text-muted-foreground text-xs">{describe(m)}</p>
        </div>
        <TrendBadge trend={m.trend} />
      </div>
      {/* Phase 17 canonical context links; each destination re-validates subject/module. */}
      <ul className="flex flex-wrap gap-x-3 text-xs" aria-label={`Actions for ${full}`}>
        <li>
          <Link href={quizHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Practice<span className="sr-only"> {full}</span>
          </Link>
        </li>
        <li>
          <Link href={importantQuestionsHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Important questions<span className="sr-only"> for {full}</span>
          </Link>
        </li>
        <li>
          <Link href={studyPlanHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Study plan<span className="sr-only"> for {full}</span>
          </Link>
        </li>
      </ul>
    </li>
  );
}

function describe(s: TrendSummary): string {
  if (s.currentAccuracy === null && s.previousAccuracy === null) return "No completed quizzes in either period";
  if (s.currentAccuracy === null) return `No activity this period · previously ${s.previousAccuracy}% over ${s.previousQuestions} questions`;
  if (s.previousAccuracy === null) return `${s.currentAccuracy}% over ${s.currentQuestions} questions (${s.currentQuizAttempts} ${s.currentQuizAttempts === 1 ? "quiz" : "quizzes"}) · no previous period data`;
  return `${s.previousAccuracy}% → ${s.currentAccuracy}% (${formatDelta(s.accuracyDelta)}) · ${s.currentQuestions} questions (${s.currentQuizAttempts} ${s.currentQuizAttempts === 1 ? "quiz" : "quizzes"})`;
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
  else if (o.trend === "improving") lines.push(`Your quiz accuracy increased by ${o.accuracyDelta} percentage points compared with the previous ${w}-day period, across ${o.currentQuestions} questions.`);
  else if (o.trend === "declining") lines.push(`Your quiz accuracy is ${Math.abs(o.accuracyDelta ?? 0)} percentage points lower than in the previous ${w}-day period, across ${o.currentQuestions} questions.`);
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
