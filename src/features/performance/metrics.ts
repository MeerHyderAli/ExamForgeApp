import type { AnswerFact, AttemptFact, SavedFact } from "@/lib/data/performance";
import type { SubjectWithModules } from "@/types";

import {
  ACCURACY_DECIMALS,
  ACTIVITY_WINDOW_30_DAYS_MS,
  ACTIVITY_WINDOW_7_DAYS_MS,
  MINIMUM_QUESTIONS_FOR_CLASSIFICATION,
  PERFORMANCE_AVERAGE_THRESHOLD,
  PERFORMANCE_STRONG_THRESHOLD,
} from "./constants";
import type { ModulePerformance, PerformanceCounts, PerformanceOverview, PerformanceStatus, StudyActivitySummary, SubjectPerformance } from "./types";

/**
 * Pure, deterministic metric functions (Phase 12A). No I/O, no Date.now():
 * callers inject `now`. Everything here is unit-tested in isolation.
 */

// ------------------------------------------------------------- accuracy

/** correct / attempted × 100 rounded to ACCURACY_DECIMALS; null when nothing attempted. */
export function calculateAccuracy(correct: number, attempted: number): number | null {
  if (attempted <= 0) return null;
  const factor = 10 ** ACCURACY_DECIMALS;
  return Math.round((correct / attempted) * 100 * factor) / factor;
}

export function classifyPerformance(questionsAttempted: number, accuracy: number | null): PerformanceStatus {
  if (accuracy === null || questionsAttempted < MINIMUM_QUESTIONS_FOR_CLASSIFICATION) return "insufficient_data";
  if (accuracy >= PERFORMANCE_STRONG_THRESHOLD) return "strong";
  if (accuracy >= PERFORMANCE_AVERAGE_THRESHOLD) return "average";
  return "needs_improvement";
}

// ------------------------------------------------------------ aggregate

/**
 * Folds attempts into counts. Only completed attempts contribute questions
 * and correct answers; in-progress/abandoned ones count in `attempts` only.
 * Defensive against bad rows (negative/oversized scores are clamped).
 */
export function aggregateAttempts(attempts: readonly AttemptFact[]): PerformanceCounts {
  let completed = 0;
  let questions = 0;
  let correct = 0;
  for (const a of attempts) {
    if (a.completedAt === null || a.totalQuestions <= 0) continue;
    completed++;
    questions += a.totalQuestions;
    correct += Math.min(Math.max(a.score, 0), a.totalQuestions);
  }
  return {
    attempts: attempts.length,
    completedAttempts: completed,
    questionsAttempted: questions,
    correctAnswers: correct,
    incorrectAnswers: questions - correct,
    accuracy: calculateAccuracy(correct, questions),
  };
}

function latest(...times: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  for (const t of times) if (t && (best === null || Date.parse(t) > Date.parse(best))) best = t;
  return best;
}

function groupBy<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const arr = m.get(k);
    if (arr) arr.push(it);
    else m.set(k, [it]);
  }
  return m;
}

/**
 * Subject → module tree with metrics, in academic order (subjects as the
 * data layer orders them: code, name; modules by number). Attempts/answers
 * whose subject/module is outside the tree are ignored (other semester,
 * deleted module) — see "current semester scope" in the docs.
 */
export function buildSubjectPerformance(subjects: readonly SubjectWithModules[], attempts: readonly AttemptFact[], answers: readonly AnswerFact[]): SubjectPerformance[] {
  const attemptsByModule = groupBy(attempts, (a) => a.moduleId);
  const answersByModule = groupBy(answers, (a) => a.moduleId);

  return subjects.map((s) => {
    const modules: ModulePerformance[] = [...s.modules]
      .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name))
      .map((m) => {
        const mAttempts = attemptsByModule.get(m.id) ?? [];
        const mAnswers = answersByModule.get(m.id) ?? [];
        const counts = aggregateAttempts(mAttempts);
        return {
          moduleId: m.id,
          moduleName: m.name,
          moduleNumber: m.number,
          subjectId: s.id,
          subjectName: s.name,
          ...counts,
          answersGenerated: mAnswers.length,
          lastActivityAt: latest(...mAttempts.map((a) => a.completedAt ?? a.createdAt), ...mAnswers.map((a) => a.createdAt)),
          status: classifyPerformance(counts.questionsAttempted, counts.accuracy),
        };
      });
    const sAttempts = modules.flatMap((m) => attemptsByModule.get(m.moduleId) ?? []);
    const counts = aggregateAttempts(sAttempts);
    return {
      subjectId: s.id,
      subjectName: s.name,
      subjectCode: s.code,
      ...counts,
      answersGenerated: modules.reduce((n, m) => n + m.answersGenerated, 0),
      lastActivityAt: latest(...modules.map((m) => m.lastActivityAt)),
      modules,
      status: classifyPerformance(counts.questionsAttempted, counts.accuracy),
    };
  });
}

// ------------------------------------------------------ strongest/weakest

interface Ranked {
  readonly accuracy: number | null;
  readonly questionsAttempted: number;
  readonly status: PerformanceStatus;
}

/** Deterministic: accuracy → more questions → name (A→Z). Ignores insufficient data. */
export function pickExtreme<T extends Ranked>(items: readonly T[], which: "strongest" | "weakest", name: (t: T) => string): T | null {
  const eligible = items.filter((i) => i.status !== "insufficient_data" && i.accuracy !== null);
  if (eligible.length === 0) return null;
  const sorted = [...eligible].sort((a, b) => {
    const acc = (b.accuracy ?? 0) - (a.accuracy ?? 0);
    if (acc !== 0) return which === "strongest" ? acc : -acc;
    const q = b.questionsAttempted - a.questionsAttempted;
    if (q !== 0) return q;
    return name(a).localeCompare(name(b));
  });
  return sorted[0] ?? null;
}

// ------------------------------------------------------------- activity

export interface ActivityInput {
  readonly attempts: readonly AttemptFact[];
  readonly answers: readonly AnswerFact[];
  readonly saved: readonly SavedFact[];
}

/** Every event's timestamp: answer generated, answer saved, attempt started, attempt completed. */
function activityEvents(input: ActivityInput): string[] {
  const events: string[] = [];
  for (const a of input.answers) events.push(a.createdAt);
  for (const s of input.saved) events.push(s.createdAt);
  for (const a of input.attempts) {
    events.push(a.createdAt);
    if (a.completedAt) events.push(a.completedAt);
  }
  return events;
}

function within(ts: string, now: Date, windowMs: number): boolean {
  const t = Date.parse(ts);
  return !Number.isNaN(t) && t <= now.getTime() && now.getTime() - t < windowMs;
}

export function summarizeActivity(input: ActivityInput, now: Date): StudyActivitySummary {
  const events = activityEvents(input);
  return {
    lastActivityAt: latest(...events),
    activityLast7Days: events.filter((e) => within(e, now, ACTIVITY_WINDOW_7_DAYS_MS)).length,
    activityLast30Days: events.filter((e) => within(e, now, ACTIVITY_WINDOW_30_DAYS_MS)).length,
    answersGeneratedLast7Days: input.answers.filter((a) => within(a.createdAt, now, ACTIVITY_WINDOW_7_DAYS_MS)).length,
    quizzesCompletedLast7Days: input.attempts.filter((a) => a.completedAt !== null && within(a.completedAt, now, ACTIVITY_WINDOW_7_DAYS_MS)).length,
  };
}

// ------------------------------------------------------------- overview

export function buildOverview(params: {
  attempts: readonly AttemptFact[];
  answersGenerated: number;
  savedAnswers: number;
  subjects: readonly SubjectPerformance[];
  strongestSubject: SubjectPerformance | null;
  weakestSubject: SubjectPerformance | null;
  lastStudyActivityAt: string | null;
}): PerformanceOverview {
  const counts = aggregateAttempts(params.attempts);
  return {
    totalQuizAttempts: counts.attempts,
    completedQuizAttempts: counts.completedAttempts,
    totalQuestionsAttempted: counts.questionsAttempted,
    totalCorrectAnswers: counts.correctAnswers,
    totalIncorrectAnswers: counts.incorrectAnswers,
    overallAccuracy: counts.accuracy,
    answersGenerated: params.answersGenerated,
    savedAnswers: params.savedAnswers,
    activeSubjects: params.subjects.filter((s) => s.attempts > 0).length,
    strongestSubject: params.strongestSubject,
    weakestSubject: params.weakestSubject,
    lastStudyActivityAt: params.lastStudyActivityAt,
  };
}
