import { TREND_MIN_QUESTIONS } from "@/features/performance/constants";
import type { TrendPoint } from "@/features/performance/types";

import { sampleHint, shortDate } from "./trend-format";

/**
 * Dependency-free SVG accuracy chart. Buckets without questions render a
 * hollow marker at the baseline and are excluded from the line, so missing
 * data never reads as 0 %. Low-sample buckets (Phase 18) get a hollow ring
 * marker; the data table (visible on request, always in the DOM) carries
 * exact values including questions and attempts per bucket. Labels are
 * thinned when there are many buckets (90-day view: 13 weeks).
 */
export function TrendChart({ points, bucketDays }: { points: readonly TrendPoint[]; bucketDays: number }) {
  const W = 600;
  const H = 180;
  const PAD = { l: 36, r: 12, t: 12, b: 28 };
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const n = points.length;
  const x = (i: number) => PAD.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (acc: number) => PAD.t + ih - (acc / 100) * ih;
  const measured = points.map((p, i) => ({ p, i })).filter(({ p }) => p.accuracy !== null);
  const path = measured.map(({ p, i }, k) => `${k === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.accuracy ?? 0).toFixed(1)}`).join(" ");
  const label = (p: TrendPoint) => (bucketDays === 1 ? shortDate(p.periodEnd) : `${shortDate(p.periodStart)}–${shortDate(p.periodEnd)}`);
  const summaryId = "trend-chart-summary";
  const summary = `Quiz accuracy per ${bucketDays === 1 ? "day" : "week"}: ${measured.length === 0 ? "no completed quizzes in this window" : measured.map(({ p }) => `${label(p)} ${p.accuracy}% (${sampleHint(p)})`).join(", ")}`;
  // Show every label up to 8 points; beyond that every other one (plus the newest) so 13 weekly labels don't collide on 360 px.
  const labelStep = n > 8 ? 2 : 1;
  const showLabel = (i: number) => i === n - 1 || (n - 1 - i) % labelStep === 0;
  const lowCount = points.filter((p) => p.sample === "low").length;

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={summaryId} className="h-auto w-full max-w-full">
        <title id={summaryId}>{summary}</title>
        {[0, 50, 100].map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="stroke-border" strokeWidth={1} strokeDasharray={g === 0 ? undefined : "3 3"} />
            <text x={PAD.l - 6} y={y(g) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {g}%
            </text>
          </g>
        ))}
        {path ? <path d={path} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {points.map((p, i) =>
          p.accuracy === null ? (
            <circle key={p.periodEnd} cx={x(i)} cy={y(0)} r={3.5} className="fill-background stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="2 2" />
          ) : (
            <g key={p.periodEnd} data-sample={p.sample}>
              {p.sample === "low" ? (
                <circle cx={x(i)} cy={y(p.accuracy)} r={4} className="fill-background stroke-primary" strokeWidth={2} />
              ) : (
                <circle cx={x(i)} cy={y(p.accuracy)} r={4} className="fill-primary" />
              )}
              {showLabel(i) ? (
                <text x={x(i)} y={y(p.accuracy) - 8} textAnchor="middle" className="fill-foreground text-[10px] font-medium">
                  {p.accuracy}%
                </text>
              ) : null}
            </g>
          )
        )}
        {points.map((p, i) =>
          showLabel(i) ? (
            <text key={p.periodEnd} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
              {bucketDays === 1 ? shortDate(p.periodEnd) : shortDate(p.periodStart)}
            </text>
          ) : null
        )}
      </svg>
      <figcaption className="text-muted-foreground text-xs">
        Dashed hollow markers are periods with no completed quiz (no accuracy, not 0 %).
        {lowCount > 0 ? ` Ring markers are periods with fewer than ${TREND_MIN_QUESTIONS} questions — treat them as indicative only.` : null}
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-medium underline-offset-4 hover:underline">Show data table</summary>
        <table className="mt-2 w-full text-xs" data-trend-table>
          <caption className="sr-only">Accuracy per period with sample size</caption>
          <thead>
            <tr className="text-muted-foreground text-left">
              <th scope="col" className="py-1 font-medium">
                {bucketDays === 1 ? "Day" : "Week"}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Quizzes
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Questions
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Correct
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Accuracy
              </th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.periodEnd} className="border-t" data-sample={p.sample}>
                <th scope="row" className="py-1 text-left font-normal">
                  {label(p)}
                </th>
                <td className="py-1 text-right tabular-nums">{p.quizAttempts}</td>
                <td className="py-1 text-right tabular-nums">{p.questionsAnswered}</td>
                <td className="py-1 text-right tabular-nums">{p.correctAnswers}</td>
                <td className="py-1 text-right tabular-nums">{p.accuracy === null ? "no data" : `${p.accuracy}%${p.sample === "low" ? " (low sample)" : ""}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
