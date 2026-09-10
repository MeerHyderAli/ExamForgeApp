import type { AnswerFact, AttemptFact, SavedFact } from "@/lib/data/performance";
import type { SubjectWithModules } from "@/types";

import { TREND_BUCKET_DAYS, TREND_DELTA_THRESHOLD, TREND_MIN_QUESTIONS, TREND_WINDOWS, type TrendWindow } from "./constants";
import { calculateAccuracy } from "./metrics";
import type { ActivityComparison, ActivityPeriod, ModuleTrend, PerformanceTrend, SubjectTrend, TrendDirection, TrendPoint, TrendSampleSize, TrendSummary } from "./types";

/**
 * Performance trends (Phase 13; Phase 18 added the 90-day window, weekly
 * buckets for it, per-bucket sample-size hints and the full module list) —
 * pure, deterministic, `now` injected.
 *
 * Sources per metric:
 *  - quiz performance (accuracy, questions, attempts): COMPLETED attempts only,
 *    timed by `completedAt`; in-progress attempts never count
 *  - generated answers: `generated_answers.created_at`
 *  - saved answers (revision activity): `saved_answers.created_at`
 *
 * Periods: current = (now − W days, now]; previous = (now − 2W days, now − W].
 * Accuracy is always Σcorrect / Σquestions per period/bucket — never an
 * average of attempt percentages.
 */

const DAY_MS = 86_400_000;

export interface TrendInput {
  readonly subjects: readonly SubjectWithModules[];
  /** Already scoped to the current-semester module tree (see core). */
  readonly attempts: readonly AttemptFact[];
  readonly answers: readonly AnswerFact[];
  readonly saved: readonly SavedFact[];
  readonly complete: boolean;
}

interface Period {
  readonly start: number; // exclusive
  readonly end: number; // inclusive
}

function inPeriod(ts: string | null, p: Period): boolean {
  if (!ts) return false;
  const t = Date.parse(ts);
  return !Number.isNaN(t) && t > p.start && t <= p.end;
}

const completedIn = (attempts: readonly AttemptFact[], p: Period) => attempts.filter((a) => a.completedAt !== null && a.totalQuestions > 0 && inPeriod(a.completedAt, p));

function tally(attempts: readonly AttemptFact[]): { attempts: number; questions: number; correct: number } {
  let questions = 0;
  let correct = 0;
  for (const a of attempts) {
    questions += a.totalQuestions;
    correct += Math.min(Math.max(a.score, 0), a.totalQuestions);
  }
  return { attempts: attempts.length, questions, correct };
}

// ------------------------------------------------------------ classification

/**
 * improving  Δ ≥ +TREND_DELTA_THRESHOLD
 * declining  Δ ≤ −TREND_DELTA_THRESHOLD
 * stable     otherwise
 * insufficient_data when either period has < TREND_MIN_QUESTIONS graded questions
 */
export function classifyTrend(currentAccuracy: number | null, previousAccuracy: number | null, currentQuestions: number, previousQuestions: number): TrendDirection {
  if (currentAccuracy === null || previousAccuracy === null) return "insufficient_data";
  if (currentQuestions < TREND_MIN_QUESTIONS || previousQuestions < TREND_MIN_QUESTIONS) return "insufficient_data";
  const delta = currentAccuracy - previousAccuracy;
  if (delta >= TREND_DELTA_THRESHOLD) return "improving";
  if (delta <= -TREND_DELTA_THRESHOLD) return "declining";
  return "stable";
}

export function summarize(attempts: readonly AttemptFact[], current: Period, previous: Period): TrendSummary {
  const c = tally(completedIn(attempts, current));
  const p = tally(completedIn(attempts, previous));
  const currentAccuracy = calculateAccuracy(c.correct, c.questions);
  const previousAccuracy = calculateAccuracy(p.correct, p.questions);
  const accuracyDelta = currentAccuracy !== null && previousAccuracy !== null ? Math.round((currentAccuracy - previousAccuracy) * 10) / 10 : null;
  return {
    currentAccuracy,
    previousAccuracy,
    accuracyDelta,
    trend: classifyTrend(currentAccuracy, previousAccuracy, c.questions, p.questions),
    currentQuestions: c.questions,
    previousQuestions: p.questions,
    currentQuizAttempts: c.attempts,
    previousQuizAttempts: p.attempts,
  };
}

// ------------------------------------------------------------------ buckets

/** Sample-size hint for one bucket: "none" ≠ 0 % — no activity is not zero performance. */
export function sampleSize(questions: number): TrendSampleSize {
  if (questions <= 0) return "none";
  return questions < TREND_MIN_QUESTIONS ? "low" : "normal";
}

/**
 * Buckets walk BACKWARD from `now` in `bucketDays` steps so the most recent
 * bucket is always full; the oldest bucket is clipped to the window start
 * (30-day view: 4 full weeks + one 2-day bucket; 90-day view: 12 full weeks +
 * one 6-day bucket = 13 points). Returned oldest → newest.
 */
export function bucketize(attempts: readonly AttemptFact[], window: TrendWindow, now: Date): TrendPoint[] {
  const bucketMs = TREND_BUCKET_DAYS[window] * DAY_MS;
  const end = now.getTime();
  const windowStart = end - window * DAY_MS;
  const points: TrendPoint[] = [];
  for (let bEnd = end; bEnd > windowStart; bEnd -= bucketMs) {
    const bStart = Math.max(bEnd - bucketMs, windowStart);
    const t = tally(completedIn(attempts, { start: bStart, end: bEnd }));
    points.push({
      periodStart: new Date(bStart).toISOString(),
      periodEnd: new Date(bEnd).toISOString(),
      quizAttempts: t.attempts,
      questionsAnswered: t.questions,
      correctAnswers: t.correct,
      accuracy: calculateAccuracy(t.correct, t.questions),
      sample: sampleSize(t.questions),
    });
  }
  return points.reverse();
}

// ----------------------------------------------------------------- ordering

const GROUP_RANK: Record<TrendDirection, number> = { improving: 0, declining: 1, stable: 2, insufficient_data: 3 };

/**
 * Group: improving → declining → stable → insufficient. Within a group:
 * improving/stable by delta desc, declining by delta asc (largest drop
 * first), then more current questions first, then name A→Z.
 */
export function compareTrends<T extends TrendSummary & { subjectName: string; moduleName?: string }>(a: T, b: T): number {
  const g = GROUP_RANK[a.trend] - GROUP_RANK[b.trend];
  if (g !== 0) return g;
  const da = a.accuracyDelta ?? 0;
  const db = b.accuracyDelta ?? 0;
  if (da !== db) return a.trend === "declining" ? da - db : db - da;
  const q = b.currentQuestions - a.currentQuestions;
  if (q !== 0) return q;
  const s = a.subjectName.localeCompare(b.subjectName);
  if (s !== 0) return s;
  return (a.moduleName ?? "").localeCompare(b.moduleName ?? "");
}

// --------------------------------------------------------------------- main

function activityPeriod(input: TrendInput, p: Period): ActivityPeriod {
  const t = tally(completedIn(input.attempts, p));
  return {
    completedQuizzes: t.attempts,
    questionsAnswered: t.questions,
    generatedAnswers: input.answers.filter((a) => inPeriod(a.createdAt, p)).length,
    savedAnswers: input.saved.filter((s) => inPeriod(s.createdAt, p)).length,
  };
}

export function computeTrend(input: TrendInput, window: TrendWindow, now: Date): PerformanceTrend {
  const end = now.getTime();
  const current: Period = { start: end - window * DAY_MS, end };
  const previous: Period = { start: end - 2 * window * DAY_MS, end: current.start };

  const overallRaw = summarize(input.attempts, current, previous);
  // Incomplete history → never claim a direction we cannot verify.
  const overall: TrendSummary = input.complete ? overallRaw : { ...overallRaw, trend: "insufficient_data" };

  const byModule = new Map<string, AttemptFact[]>();
  for (const a of input.attempts) {
    const arr = byModule.get(a.moduleId);
    if (arr) arr.push(a);
    else byModule.set(a.moduleId, [a]);
  }

  const subjectTrends: SubjectTrend[] = [];
  const moduleTrends: ModuleTrend[] = [];
  for (const s of input.subjects) {
    const sAttempts: AttemptFact[] = [];
    for (const m of s.modules) {
      const mAttempts = byModule.get(m.id) ?? [];
      sAttempts.push(...mAttempts);
      const ms = summarize(mAttempts, current, previous);
      moduleTrends.push({ ...ms, trend: input.complete ? ms.trend : "insufficient_data", subjectId: s.id, subjectName: s.name, moduleId: m.id, moduleName: m.name, moduleNumber: m.number });
    }
    const ss = summarize(sAttempts, current, previous);
    subjectTrends.push({ ...ss, trend: input.complete ? ss.trend : "insufficient_data", subjectId: s.id, subjectName: s.name });
  }
  subjectTrends.sort(compareTrends);
  moduleTrends.sort(compareTrends);

  const activity: ActivityComparison = { current: activityPeriod(input, current), previous: activityPeriod(input, previous) };

  return {
    window,
    bucketDays: TREND_BUCKET_DAYS[window],
    currentStart: new Date(current.start).toISOString(),
    previousStart: new Date(previous.start).toISOString(),
    end: now.toISOString(),
    overall,
    activity,
    points: bucketize(input.attempts, window, now),
    subjectTrends,
    moduleTrends,
    improvingSubjects: subjectTrends.filter((s) => s.trend === "improving"),
    decliningSubjects: subjectTrends.filter((s) => s.trend === "declining"),
    improvingModules: moduleTrends.filter((m) => m.trend === "improving"),
    decliningModules: moduleTrends.filter((m) => m.trend === "declining"),
    hasQuizHistory: input.attempts.some((a) => a.completedAt !== null && a.totalQuestions > 0),
    complete: input.complete,
  };
}

/** Validates a URL/search value against the supported windows. */
export function parseTrendWindow(raw: unknown, fallback: TrendWindow): TrendWindow {
  const n = typeof raw === "string" ? (/^\d{1,3}$/.test(raw.trim()) ? Number(raw) : NaN) : typeof raw === "number" ? raw : NaN;
  return (TREND_WINDOWS as readonly number[]).includes(n) ? (n as TrendWindow) : fallback;
}
