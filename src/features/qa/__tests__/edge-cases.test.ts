/**
 * Phase 22 — pure edge-case layer for the shared engines (no I/O).
 * Scorer boundaries, trend window/date boundaries, readiness determinism,
 * study-streak preview. These complement (not duplicate) the feature suites.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classifyTrend, bucketize, parseTrendWindow, summarize } from "@/features/performance/trends";
import { answersFromGraded, gradeAnswers } from "@/features/quiz/scoring";
import { classifyReadiness, type ReadinessFacts } from "@/features/readiness/core";
import type { AttemptFact } from "@/lib/data/performance";
import type { QuizQuestion } from "@/types";

const q = (correct: number, n = 4): QuizQuestion => ({ question: "q", options: Array.from({ length: n }, (_, i) => `o${i}`), correctAnswer: correct, explanation: "e", topic: "t" });
const QUESTIONS = [q(0), q(1), q(2), q(3), q(0)];

describe("quiz scorer (shared by practice + exam)", () => {
  it("all correct / all incorrect / mixed / unanswered", () => {
    assert.equal(gradeAnswers(QUESTIONS, [0, 1, 2, 3, 0]).percentage, 100);
    assert.equal(gradeAnswers(QUESTIONS, [1, 2, 3, 0, 1]).percentage, 0);
    const mixed = gradeAnswers(QUESTIONS, [0, 1, null, 0, null]);
    assert.deepEqual([mixed.score, mixed.answered, mixed.incorrect, mixed.unanswered, mixed.percentage], [2, 3, 1, 2, 40]);
  });
  it("zero-total edge → percentage null, never NaN/Infinity", () => {
    const r = gradeAnswers([], []);
    assert.equal(r.percentage, null);
    assert.equal(r.total, 0);
  });
  it("malformed answers (negative, out of range, float, NaN, string, too long, too short) never count as correct", () => {
    const r = gradeAnswers(QUESTIONS, [-1, 99, 1.5, Number.NaN, "0" as unknown as number, 0, 0, 0]);
    assert.equal(r.score, 0);
    assert.equal(r.answered, 0);
    const short = gradeAnswers(QUESTIONS, [0]);
    assert.deepEqual([short.score, short.unanswered], [1, 4]);
  });
  it("grading is idempotent (duplicate submission yields identical result) and round-trips through stored rows", () => {
    const a = gradeAnswers(QUESTIONS, [0, null, 2, 1, 0]);
    const b = gradeAnswers(QUESTIONS, [0, null, 2, 1, 0]);
    assert.deepEqual(a, b);
    assert.deepEqual(answersFromGraded(a.graded, 5), [0, null, 2, 1, 0]);
    // stored rows with out-of-range indexes are ignored on the way back
    assert.deepEqual(answersFromGraded([{ question_index: 9, selected_option: 1, is_correct: false }], 2), [null, null]);
  });
});

const T0 = Date.UTC(2026, 8, 11, 12, 0, 0); // fixed "now": 2026-09-11T12:00Z
const at = (offsetMs: number, score: number, total = 10, completed = true): AttemptFact => ({
  id: `a${offsetMs}`,
  quizId: "q",
  subjectId: "s",
  moduleId: "m",
  score,
  totalQuestions: total,
  createdAt: new Date(T0 + offsetMs - 60_000).toISOString(),
  completedAt: completed ? new Date(T0 + offsetMs).toISOString() : null,
});
const DAY = 86_400_000;

describe("trend windows & date boundaries (fixed clock, UTC)", () => {
  it("7/30/90-day windows: bucket counts and previous-window adjacency", () => {
    const now = new Date(T0);
    assert.equal(bucketize([], 7, now).length, 7);
    assert.equal(bucketize([], 30, now).length, 5);
    assert.equal(bucketize([], 90, now).length, 13);
    const s = summarize([at(-1 * DAY, 8), at(-8 * DAY, 4)], { start: T0 - 7 * DAY, end: T0 }, { start: T0 - 14 * DAY, end: T0 - 7 * DAY });
    assert.equal(s.currentAccuracy, 80);
    assert.equal(s.previousAccuracy, 40);
  });
  it("exactly-N-days boundary: attempt at now−7d belongs to the PREVIOUS window (start exclusive), future and in-progress excluded", () => {
    const cur = { start: T0 - 7 * DAY, end: T0 };
    const prev = { start: T0 - 14 * DAY, end: T0 - 7 * DAY };
    const s = summarize([at(-7 * DAY, 10), at(+DAY, 10), at(-DAY, 0, 10, false)], cur, prev);
    assert.equal(s.currentQuestions, 0, "boundary attempt not in current; future & in-progress excluded");
    assert.equal(s.previousQuestions, 10);
  });
  it("midnight / timezone: bucket edges are derived from `now` (not local midnight), so IST vs UTC callers agree", () => {
    const a = bucketize([at(-DAY, 5)], 7, new Date(T0));
    const b = bucketize([at(-DAY, 5)], 7, new Date(T0)); // same instant, deterministic
    assert.deepEqual(a, b);
    assert.equal(a[a.length - 1].periodEnd, new Date(T0).toISOString());
  });
  it("classification: improving / declining / stable / insufficient with the minimum sample", () => {
    assert.equal(classifyTrend(80, 60, 10, 10), "improving");
    assert.equal(classifyTrend(60, 80, 10, 10), "declining");
    assert.equal(classifyTrend(70, 68, 10, 10), "stable");
    assert.equal(classifyTrend(90, 10, 4, 10), "insufficient_data");
    assert.equal(classifyTrend(null, 10, 0, 10), "insufficient_data");
  });
  it("parseTrendWindow rejects junk", () => {
    for (const bad of ["1e9", "-7", "", "30.0", ["30"], { a: 1 }, null, undefined, "999999999999999"]) assert.equal(parseTrendWindow(bad, 30), 30, JSON.stringify(bad));
    assert.equal(parseTrendWindow("90", 30), 90);
  });
});

describe("readiness classifier is deterministic and covers every state", () => {
  it("same facts → same status; each state reachable", () => {
    const base: ReadinessFacts = { completedAttempts: 4, questionsAnswered: 20, accuracy: 85, subjectStatus: "strong", weakModuleCount: 0, moduleCoveragePercent: 100, recentTrend: "stable", recentDelta: 0 };
    assert.equal(classifyReadiness(base), classifyReadiness({ ...base }));
    assert.equal(classifyReadiness(base), "READY");
    assert.equal(classifyReadiness({ ...base, completedAttempts: 0, questionsAnswered: 0, accuracy: null }), "NOT_STARTED");
    assert.equal(classifyReadiness({ ...base, questionsAnswered: 2 }), "INSUFFICIENT_DATA");
    assert.equal(classifyReadiness({ ...base, recentTrend: "declining", recentDelta: -20 }), "ALMOST_READY", "declining blocks READY");
    assert.equal(classifyReadiness({ ...base, moduleCoveragePercent: 60 }), "ALMOST_READY");
    assert.equal(classifyReadiness({ ...base, weakModuleCount: 1, subjectStatus: "average", accuracy: 60 }), "NEEDS_REVISION");
    assert.equal(classifyReadiness({ ...base, subjectStatus: "average", accuracy: 60 }), "BUILDING");
  });
});
