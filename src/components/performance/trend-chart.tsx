import type { TrendPoint } from "@/features/performance/types";

import { shortDate } from "./trend-format";

/**
 * Dependency-free SVG accuracy chart. Buckets without questions render a
 * hollow marker at the baseline and are excluded from the line, so missing
 * data never reads as 0 %. A visually-hidden table carries exact values.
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
  const summary = `Quiz accuracy per ${bucketDays === 1 ? "day" : "week"}: ${measured.length === 0 ? "no completed quizzes in this window" : measured.map(({ p }) => `${label(p)} ${p.accuracy}%`).join(", ")}`;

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
            <g key={p.periodEnd}>
              <circle cx={x(i)} cy={y(p.accuracy)} r={4} className="fill-primary" />
              <text x={x(i)} y={y(p.accuracy) - 8} textAnchor="middle" className="fill-foreground text-[10px] font-medium">
                {p.accuracy}%
              </text>
            </g>
          )
        )}
        {points.map((p, i) => (
          <text key={p.periodEnd} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            {bucketDays === 1 ? shortDate(p.periodEnd) : shortDate(p.periodStart)}
          </text>
        ))}
      </svg>
      <figcaption className="text-muted-foreground text-xs">Hollow markers are periods with no completed quiz (no accuracy, not 0 %).</figcaption>
      <table className="sr-only">
        <caption>Accuracy per period</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Completed quizzes</th>
            <th scope="col">Questions</th>
            <th scope="col">Correct</th>
            <th scope="col">Accuracy</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.periodEnd}>
              <th scope="row">{label(p)}</th>
              <td>{p.quizAttempts}</td>
              <td>{p.questionsAnswered}</td>
              <td>{p.correctAnswers}</td>
              <td>{p.accuracy === null ? "no data" : `${p.accuracy}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
