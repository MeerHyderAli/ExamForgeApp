/** Phase 18 — long-term history UI rendered against trend DTO fixtures (90-day view, sample hints, module breakdown). */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { ProgressSection, whatChanged } from "@/components/performance/progress-section";
import { TrendChart } from "@/components/performance/trend-chart";
import { sampleHint } from "@/components/performance/trend-format";
import { TrendWindowSelector } from "@/components/performance/trend-window-selector";
import { bucketize, computeTrend } from "../trends";
import type { AttemptFact } from "@/lib/data/performance";
import type { SubjectWithModules } from "@/types";
import type { ModuleTrend, PerformanceTrend, SubjectTrend, TrendPoint, TrendSummary } from "../types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const NOW = new Date("2026-09-09T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
let seq = 0;
const att = (module: string, score: number, total: number, at: string): AttemptFact => (seq++, { id: `a${seq}`, quizId: `q${seq}`, subjectId: module.split("-m")[0], moduleId: module, score, totalQuestions: total, createdAt: at, completedAt: at });
const SUBJECTS = [
  { id: "ds", name: "Data Structures", code: null, scheme_id: "s", branch_id: "b", semester_id: "sem", is_active: true, created_at: daysAgo(400), updated_at: daysAgo(400), modules: [1, 2].map((n) => ({ id: `ds-m${n}`, subject_id: "ds", number: n, name: n === 1 ? "Arrays" : "Trees", created_at: daysAgo(400), updated_at: daysAgo(400) })) },
  { id: "os", name: "Operating Systems", code: null, scheme_id: "s", branch_id: "b", semester_id: "sem", is_active: true, created_at: daysAgo(400), updated_at: daysAgo(400), modules: [{ id: "os-m1", subject_id: "os", number: 1, name: "Processes", created_at: daysAgo(400), updated_at: daysAgo(400) }] },
] as unknown as SubjectWithModules[];

const SUM = (o: Partial<TrendSummary> = {}): TrendSummary => ({ currentAccuracy: 72.4, previousAccuracy: 65.1, accuracyDelta: 7.3, trend: "improving", currentQuestions: 184, previousQuestions: 120, currentQuizAttempts: 23, previousQuizAttempts: 15, ...o });
const ST = (id: string, name: string, o: Partial<TrendSummary> = {}): SubjectTrend => ({ subjectId: id, subjectName: name, ...SUM(o) });
const MT = (sid: string, sname: string, mid: string, n: number, mname: string, o: Partial<TrendSummary> = {}): ModuleTrend => ({ subjectId: sid, subjectName: sname, moduleId: mid, moduleNumber: n, moduleName: mname, ...SUM(o) });

const POINTS: TrendPoint[] = bucketize([att("ds-m1", 8, 10, daysAgo(2)), att("ds-m1", 1, 1, daysAgo(20)), att("ds-m2", 3, 4, daysAgo(45))], 90, NOW);
const TREND90: PerformanceTrend = {
  window: 90,
  bucketDays: 7,
  currentStart: daysAgo(90),
  previousStart: daysAgo(180),
  end: NOW.toISOString(),
  overall: SUM(),
  activity: { current: { completedQuizzes: 23, questionsAnswered: 184, generatedAnswers: 40, savedAnswers: 3 }, previous: { completedQuizzes: 15, questionsAnswered: 120, generatedAnswers: 12, savedAnswers: 0 } },
  points: POINTS,
  subjectTrends: [ST("ds", "Data Structures"), ST("os", "Operating Systems", { trend: "insufficient_data", currentAccuracy: null, previousAccuracy: null, accuracyDelta: null, currentQuestions: 0, previousQuestions: 0, currentQuizAttempts: 0, previousQuizAttempts: 0 })],
  moduleTrends: [MT("ds", "Data Structures", "ds-m1", 1, "Arrays"), MT("ds", "Data Structures", "ds-m2", 2, "Trees", { trend: "declining", accuracyDelta: -6.2, currentAccuracy: 50, previousAccuracy: 56.2 }), MT("os", "Operating Systems", "os-m1", 1, "Processes", { trend: "insufficient_data", currentAccuracy: null, previousAccuracy: null, accuracyDelta: null, currentQuestions: 0, currentQuizAttempts: 0 })],
  improvingSubjects: [],
  decliningSubjects: [],
  improvingModules: [],
  decliningModules: [],
  hasQuizHistory: true,
  complete: true,
};

describe("Long-term history UI (Phase 18)", () => {
  it("window selector offers 7 / 30 / 90 days with aria-current on the selected one and '90 days' wording", () => {
    const h = html(<TrendWindowSelector selected={90} />);
    for (const w of [7, 30, 90]) assert.ok(h.includes(`href="/performance?trend=${w}"`), String(w));
    assert.match(h, /aria-current="true"[^>]*href="\/performance\?trend=90"/);
    assert.ok(h.includes(">90 days<"));
    assert.ok(!/months/i.test(h));
    assert.equal((h.match(/aria-current="true"/g) ?? []).length, 1);
  });

  it("history summary card: window label, overall trend badge, one-decimal accuracies, pp delta, questions and quizzes", () => {
    const h = html(<ProgressSection trend={TREND90} />);
    assert.ok(h.includes('data-history-summary="90"'));
    const t = text(h);
    assert.match(t, /Performance history — last 90 days/);
    assert.match(t, /90-day accuracy\s*72\.4%/);
    assert.match(t, /Previous 90-day accuracy\s*65\.1%/);
    assert.match(t, /Change\s*\+7\.3 pp/);
    assert.match(t, /Questions\s*184/);
    assert.match(t, /Completed quizzes\s*23/);
    assert.match(t, /Overall trend:\s*.*Improving/);
    assert.ok(h.includes('data-trend-window="90"'));
    assert.ok(!t.includes("72.438"));
  });

  it("chart: 13 weekly points, empty weeks hollow (not 0 %), low-sample ring markers, thinned labels, visible data table with questions/attempts", () => {
    const h = html(<TrendChart points={POINTS} bucketDays={7} />);
    assert.equal(POINTS.length, 13);
    assert.equal((h.match(/stroke-dasharray="2 2"/g) ?? []).length, 10, "10 empty weeks as hollow dashed markers");
    assert.equal((h.match(/data-sample="low"/g) ?? []).length, 2 * 2, "two low-sample buckets: ring marker in svg + table row");
    assert.ok(h.includes('data-sample="normal"'));
    assert.match(h, /<title id="trend-chart-summary">Quiz accuracy per week: [^<]*75% \(1 quiz · 4 questions\)[^<]*100% \(1 quiz · 1 question\)[^<]*80% \(1 quiz · 10 questions\)/);
    assert.ok(h.includes("Ring markers are periods with fewer than 5 questions"));
    assert.ok(h.includes("<details"), "data table is toggleable but always in the DOM");
    assert.ok(h.includes("data-trend-table"));
    assert.match(h, /<th scope="col"[^>]*>Week<\/th>/);
    assert.match(h, /100%\s*\(low sample\)/);
    assert.match(h, /75%\s*\(low sample\)/);
    assert.equal((h.match(/>no data<\/td>/g) ?? []).length, 10);
    // x-axis: 13 points → every other label plus the newest = 7 labels
    assert.equal((h.match(/y="172"/g) ?? []).length, 7);
    assert.ok(!/font-medium">0%<\/text>/.test(h), "no data point label reads 0% (only the axis gridline does)");
  });

  it("sampleHint wording: 'no completed quiz', '1 quiz · 1 question', '2 quizzes · 12 questions'", () => {
    assert.equal(sampleHint({ quizAttempts: 0, questionsAnswered: 0 }), "no completed quiz");
    assert.equal(sampleHint({ quizAttempts: 1, questionsAnswered: 1 }), "1 quiz · 1 question");
    assert.equal(sampleHint({ quizAttempts: 2, questionsAnswered: 12 }), "2 quizzes · 12 questions");
  });

  it("subject progress: each subject expands to its modules with Phase 17 contextual links; module ids never visible", () => {
    const h = html(<ProgressSection trend={TREND90} />);
    assert.ok(h.includes('data-subject-trend="improving"') && h.includes('data-subject-trend="insufficient_data"'));
    assert.equal((h.match(/data-module-trend=/g) ?? []).length, 3);
    assert.match(h, /<summary[^>]*>Modules \(2\)<span class="sr-only"> for Data Structures<\/span><\/summary>/);
    assert.ok(h.includes('aria-label="Module progress for Data Structures"'));
    assert.ok(h.includes('href="/quiz?subject=ds&amp;module=ds-m2"'));
    assert.ok(h.includes('href="/important-questions?subject=ds&amp;module=ds-m2"'));
    assert.ok(h.includes('href="/study-plan?subject=ds&amp;module=ds-m2"'));
    assert.ok(h.includes('href="/exam-prep?subject=ds"'), "subject-level Prepare link unchanged");
    assert.ok(h.includes("Practice<span class=\"sr-only\"> Data Structures — Module 2 — Trees</span>"));
    assert.match(text(h), /Module 2 — Trees\s*56\.2% → 50% \(-6\.2 pp\)/);
    assert.match(text(h), /Module 1 — Processes\s*No completed quizzes in either period/);
    assert.ok(!text(h).includes("ds-m2") && !text(h).includes("os-m1"));
  });

  it("what changed: pp wording with question count; declining; insufficient copy — never '%' deltas", () => {
    const lines = whatChanged(TREND90);
    assert.match(lines[0], /^Your quiz accuracy increased by 7\.3 percentage points compared with the previous 90-day period, across 184 questions\.$/);
    const dec = whatChanged({ ...TREND90, overall: SUM({ trend: "declining", accuracyDelta: -6.2, currentQuestions: 40 }) });
    assert.match(dec[0], /6\.2 percentage points lower than in the previous 90-day period, across 40 questions/);
    const ins = whatChanged({ ...TREND90, overall: SUM({ trend: "insufficient_data", currentQuestions: 3, previousQuestions: 2 }) });
    assert.match(ins[0], /Not enough completed quiz questions in both periods to classify a trend/);
    assert.ok(lines.every((l) => !/by [\d.]+%/.test(l)));
  });

  it("empty state: no history → 'No performance history yet' + /quiz CTA, no chart, no summary numbers", () => {
    const empty = computeTrend({ subjects: SUBJECTS, attempts: [], answers: [], saved: [], complete: true }, 90, NOW);
    const h = html(<ProgressSection trend={empty} />);
    assert.ok(h.includes("No performance history yet."));
    assert.ok(h.includes('href="/quiz"'));
    assert.ok(!h.includes("<svg") && !h.includes("data-history-summary"));
    assert.match(text(h), /last 90 days with the 90 days before/);
  });

  it("low-sample state: 1 quiz · 1 question shows the accuracy, an explicit low-sample note and insufficient trend", () => {
    const low = computeTrend({ subjects: SUBJECTS, attempts: [att("ds-m1", 1, 1, daysAgo(1))], answers: [], saved: [], complete: true }, 90, NOW);
    const h = html(<ProgressSection trend={low} />);
    assert.ok(h.includes("data-low-sample"));
    assert.match(text(h), /Based on 1 completed quiz · 1 question — too little data to classify a trend/);
    assert.match(text(h), /90-day accuracy\s*100%/);
    assert.match(text(h), /Insufficient data/);
  });

  it("7- and 30-day rendering unchanged in structure: daily/weekly labels, correct window copy", () => {
    const t7 = computeTrend({ subjects: SUBJECTS, attempts: [att("ds-m1", 7, 10, daysAgo(1))], answers: [], saved: [], complete: true }, 7, NOW);
    const h7 = html(<ProgressSection trend={t7} />);
    assert.ok(h7.includes('data-trend-window="7"') && h7.includes("Performance history — last 7 days"));
    assert.match(h7, /<th scope="col"[^>]*>Day<\/th>/);
    const t30 = computeTrend({ subjects: SUBJECTS, attempts: [att("ds-m1", 7, 10, daysAgo(1))], answers: [], saved: [], complete: true }, 30, NOW);
    const h30 = html(<ProgressSection trend={t30} />);
    assert.ok(h30.includes('data-trend-window="30"'));
    assert.equal((h30.match(/<tr class="border-t" data-sample=/g) ?? []).length, 5);
  });

  it("page reads ?trend via parseTrendWindow and the DTO leaks no raw fields", async () => {
    const page = await readFile(new URL("../../../app/(protected)/(app)/performance/page.tsx", import.meta.url), "utf8");
    assert.match(page, /parseTrendWindow\(/);
    assert.match(page, /DEFAULT_TREND_WINDOW/);
    const h = text(html(<ProgressSection trend={TREND90} />));
    for (const forbidden of ["user_id", "quiz_id", "completed_at", "created_at", NOW.toISOString()]) assert.ok(!h.includes(forbidden), forbidden);
  });
});
