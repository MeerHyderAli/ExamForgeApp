/** Phase 13 — "Progress over time" UI rendered against trend DTO fixtures. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { PerformanceDashboard } from "@/components/performance/performance-dashboard";
import { ProgressSection, whatChanged } from "@/components/performance/progress-section";
import { TrendChart } from "@/components/performance/trend-chart";
import { TrendWindowSelector } from "@/components/performance/trend-window-selector";
import type { PerformanceTrend, StudentPerformanceAnalytics, SubjectTrend, TrendPoint, TrendSummary } from "../types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const SUM = (o: Partial<TrendSummary> = {}): TrendSummary => ({ currentAccuracy: 58, previousAccuracy: 46, accuracyDelta: 12, trend: "improving", currentQuestions: 40, previousQuestions: 30, currentQuizAttempts: 7, previousQuizAttempts: 4, ...o });
const ST = (id: string, name: string, o: Partial<TrendSummary>): SubjectTrend => ({ subjectId: id, subjectName: name, ...SUM(o) });
const pt = (i: number, acc: number | null, q = acc === null ? 0 : 10): TrendPoint => ({ periodStart: `2026-09-0${i}T12:00:00.000Z`, periodEnd: `2026-09-0${i + 1}T12:00:00.000Z`, quizAttempts: q ? 1 : 0, questionsAnswered: q, correctAnswers: acc === null ? 0 : Math.round((q * acc) / 100), accuracy: acc, sample: q === 0 ? "none" : q < 5 ? "low" : "normal" });
const POINTS = [pt(1, 40), pt(2, null), pt(3, 50), pt(4, 60), pt(5, null), pt(6, 70), pt(7, 80)];

const SUBJECT_TRENDS: SubjectTrend[] = [
  ST("ds", "Data Structures", { trend: "improving", accuracyDelta: 20, previousAccuracy: 40, currentAccuracy: 60 }),
  ST("os", "Operating Systems", { trend: "declining", accuracyDelta: -15, previousAccuracy: 70, currentAccuracy: 55 }),
  ST("db", "DBMS", { trend: "stable", accuracyDelta: 2, previousAccuracy: 60, currentAccuracy: 62 }),
  ST("cn", "Computer Networks", { trend: "insufficient_data", accuracyDelta: null, previousAccuracy: null, currentAccuracy: null, currentQuestions: 0, previousQuestions: 0, currentQuizAttempts: 0, previousQuizAttempts: 0 }),
];
const TREND: PerformanceTrend = {
  window: 30,
  bucketDays: 7,
  currentStart: "2026-08-10T12:00:00.000Z",
  previousStart: "2026-07-11T12:00:00.000Z",
  end: "2026-09-09T12:00:00.000Z",
  overall: SUM(),
  activity: { current: { completedQuizzes: 7, questionsAnswered: 68, generatedAnswers: 23, savedAnswers: 2 }, previous: { completedQuizzes: 4, questionsAnswered: 32, generatedAnswers: 11, savedAnswers: 0 } },
  points: POINTS,
  subjectTrends: SUBJECT_TRENDS,
  moduleTrends: [],
  improvingSubjects: [SUBJECT_TRENDS[0]],
  decliningSubjects: [SUBJECT_TRENDS[1]],
  improvingModules: [{ subjectId: "ds", subjectName: "Data Structures", moduleId: "ds-m2", moduleName: "Trees", moduleNumber: 2, ...SUM() }],
  decliningModules: [],
  hasQuizHistory: true,
  complete: true,
};

describe("Progress over time UI (Phase 13)", () => {
  it("renders the section with summary numbers, badges, subject list and activity table", () => {
    const h = html(<ProgressSection trend={TREND} />);
    assert.ok(h.includes('data-trend-window="30"'));
    assert.ok(h.includes("Progress over time"));
    const t = text(h);
    assert.match(t, /46% → 58%/);
    assert.match(t, /Improving/);
    assert.match(t, /\+12 pp/);
    assert.match(t, /7 quizzes/);
    assert.match(t, /↑ 3 from previous period/);
    assert.match(t, /Completed quizzes 4 7/);
    assert.match(t, /Generated answers 11 23/);
    for (const s of ["Data Structures", "Operating Systems", "DBMS", "Computer Networks"]) assert.ok(h.includes(s), s);
    assert.deepEqual([...h.matchAll(/data-subject-trend="([^"]+)"/g)].map((m) => m[1]), ["improving", "declining", "stable", "insufficient_data"]);
  });

  it("window selector links to ?trend=7 / ?trend=30 with aria-current on the active one", () => {
    const h7 = html(<TrendWindowSelector selected={7} />);
    assert.ok(h7.includes('href="/performance?trend=7"') && h7.includes('href="/performance?trend=30"'));
    assert.match(h7, /<a aria-current="true"[^>]*href="\/performance\?trend=7"/);
    assert.doesNotMatch(h7, /<a aria-current="true"[^>]*href="\/performance\?trend=30"/);
    const h30 = html(<ProgressSection trend={{ ...TREND, window: 7, bucketDays: 1 }} />);
    assert.ok(h30.includes('data-trend-window="7"'));
    assert.match(h30, /Previous 7d/);
  });

  it("chart: accessible title with exact values, sr-only table, hollow markers for null buckets (no 0%)", () => {
    const h = html(<TrendChart points={POINTS} bucketDays={1} />);
    assert.ok(h.includes('role="img"') && h.includes('aria-labelledby="trend-chart-summary"'));
    assert.match(h, /<title id="trend-chart-summary">Quiz accuracy per day: [^<]*40%[^<]*80%/);
    // Phase 18: the exact-value table is a real (details-toggled) table with questions/attempts, not sr-only.
    assert.ok(h.includes("data-trend-table"));
    assert.equal((h.match(/>no data<\/td>/g) ?? []).length, 2);
    assert.equal((h.match(/stroke-dasharray="2 2"/g) ?? []).length, 2, "two hollow markers");
    assert.ok(!/>0%<\/text>(?![\s\S]*<line)/.test(h.replace(/<text[^>]*>0%<\/text>\s*<\/g>/, "")), "no data point labelled 0%");
    const empty = html(<TrendChart points={POINTS.map((p) => ({ ...p, accuracy: null, questionsAnswered: 0, quizAttempts: 0, correctAnswers: 0 }))} bucketDays={1} />);
    assert.ok(empty.includes("no completed quizzes in this window"));
    assert.ok(!empty.includes("<path"));
  });

  it("states: improving / declining / stable / insufficient copy is neutral and numeric", () => {
    assert.match(whatChanged(TREND)[0], /increased by 12 percentage points compared with the previous 30-day period/);
    const dec = { ...TREND, overall: SUM({ trend: "declining", accuracyDelta: -9, currentAccuracy: 41, previousAccuracy: 50 }) };
    assert.match(whatChanged(dec)[0], /9 percentage points lower than in the previous 30-day period/);
    assert.doesNotMatch(whatChanged(dec).join(" "), /fail|worst|bad/i);
    const stable = { ...TREND, overall: SUM({ trend: "stable", accuracyDelta: 2 }) };
    assert.match(whatChanged(stable)[0], /about the same .*\+2 pp/);
    const onlyCurrent = { ...TREND, overall: SUM({ trend: "insufficient_data", previousAccuracy: null, accuracyDelta: null, previousQuestions: 0, previousQuizAttempts: 0 }) };
    assert.match(whatChanged(onlyCurrent)[0], /no completed quiz in the previous 30-day period/);
    const h = html(<ProgressSection trend={onlyCurrent} />);
    assert.ok(h.includes("Insufficient data") && !h.includes("→ 58%"));
    assert.match(whatChanged(TREND).join(" "), /Strongest improvement: Data Structures \(\+20 pp\)/);
    assert.match(whatChanged(TREND).join(" "), /Needs attention: Operating Systems \(-15 pp\)/);
    assert.match(whatChanged(TREND).join(" "), /Module 2 — Trees \(Data Structures\)/);
  });

  it("no quiz history → 'Complete a quiz' state, no chart or numbers", () => {
    const h = html(<ProgressSection trend={{ ...TREND, hasQuizHistory: false }} />);
    assert.ok(h.includes("No performance history yet."));
    assert.ok(h.includes("Complete a quiz to start building your performance history."));
    assert.ok(h.includes('href="/quiz"'));
    assert.ok(!h.includes("<svg") && !h.includes("58%"));
  });

  it("no activity in the selected period but history exists → explicit message, not declining", () => {
    const t: PerformanceTrend = { ...TREND, overall: SUM({ currentAccuracy: null, accuracyDelta: null, trend: "insufficient_data", currentQuestions: 0, currentQuizAttempts: 0 }), activity: { ...TREND.activity, current: { completedQuizzes: 0, questionsAnswered: 0, generatedAnswers: 0, savedAnswers: 0 } } };
    const h = html(<ProgressSection trend={t} />);
    assert.ok(h.includes("No activity in this period"));
    // overall badge is insufficient_data (subject rows keep their own labels)
    assert.match(h, /data-trend="insufficient_data"/);
    assert.ok(!text(h).includes("46% → "), "no current accuracy is displayed");
    assert.match(whatChanged(t)[0], /No quiz was completed in the last 30 days. Your previous-period accuracy was 46%/);
  });

  it("incomplete history shows a notice and withholds the direction", () => {
    const h = html(<ProgressSection trend={{ ...TREND, complete: false, overall: SUM({ trend: "insufficient_data" }) }} />);
    assert.ok(h.includes("marked insufficient rather than estimated"));
    assert.match(whatChanged({ ...TREND, complete: false })[0], /could not be loaded/);
  });

  it("dashboard renders the section only when a trend is supplied; page reads ?trend via parseTrendWindow", async () => {
    const a: StudentPerformanceAnalytics = {
      overview: { totalQuizAttempts: 1, completedQuizAttempts: 1, totalQuestionsAttempted: 10, totalCorrectAnswers: 5, totalIncorrectAnswers: 5, overallAccuracy: 50, answersGenerated: 0, savedAnswers: 0, activeSubjects: 1, strongestSubject: null, weakestSubject: null, lastStudyActivityAt: null },
      subjects: [],
      strongestSubject: null,
      weakestSubject: null,
      strongestModule: null,
      weakestModule: null,
      activity: { lastActivityAt: null, activityLast7Days: 0, activityLast30Days: 0, answersGeneratedLast7Days: 0, quizzesCompletedLast7Days: 0 },
      recommendations: [],
      computedAt: TREND.end,
    };
    assert.ok(html(<PerformanceDashboard analytics={a} trend={TREND} />).includes("Progress over time"));
    assert.ok(!html(<PerformanceDashboard analytics={a} />).includes("Progress over time"));
    const page = await readFile("src/app/(protected)/(app)/performance/page.tsx", "utf8");
    assert.match(page, /parseTrendWindow\(/);
    assert.match(page, /\{ trendWindow \}/);
    assert.ok(!page.includes("createBrowserClient"));
    const h = html(<ProgressSection trend={TREND} />);
    for (const forbidden of ["user_id", "quiz_id", "completed_at", "ds-m2", TREND.end]) assert.ok(!text(h).includes(forbidden), forbidden);
  });
});
