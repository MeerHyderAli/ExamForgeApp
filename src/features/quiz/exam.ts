import "server-only";

import { getModule, getSubject } from "@/lib/data/academic";
import { completeQuizAttemptOnce, createQuizAttempt, getQuiz, getQuizAttempt, listInProgressAttempts, saveQuizAttemptProgress } from "@/lib/data/quizzes";
import type { Module, Quiz, QuizAttempt, Subject } from "@/types";

import { fail, generateQuizForUser, quizMeta, type ActiveQuestion, type QuizContext, type QuizMeta, type QuizResult } from "./core";
import type { QuizErrorCode } from "./errors";
import { EXAM_GRACE_SECONDS, examAnswerSchema, examConfigSchema, examDurationSeconds, examSubmitSchema } from "./exam-schemas";
import { answersFromGraded, gradeAnswers } from "./scoring";

/**
 * Exam simulation (Phase 15) on top of the Phase 8 quiz engine.
 *
 * Lifecycle (all on the existing `quiz_attempts` row — no new table):
 *   startExam      → generateQuizForUser (same generation, usage charge,
 *                    persistence) + createQuizAttempt → IN_PROGRESS
 *                    (`completed_at IS NULL`; `created_at` is the trusted start)
 *   saveExamAnswer → answers jsonb updated while in progress (survives refresh)
 *   submitExam     → gradeAnswers (shared scorer) + completeQuizAttemptOnce
 *                    (guarded update: a completed attempt is never rewritten)
 *   loadExam       → in progress: questions WITHOUT keys + saved answers +
 *                    server deadline; expired: auto-completed from saved
 *                    answers; completed: full review
 *
 * Timer: deadline = attempt.created_at + questionCount × 90 s, computed on the
 * server from an immutable column; the client countdown is display only.
 * Past deadline + grace the client payload is ignored and the saved
 * progress is scored.
 */
export type ExamState = "in_progress" | "completed";

export interface ActiveExam extends QuizMeta {
  attemptId: string;
  state: "in_progress";
  questions: ActiveQuestion[];
  /** Saved answers, one per question (null = unanswered). */
  answers: (number | null)[];
  startedAt: string;
  /** ISO deadline (server authority). */
  deadlineAt: string;
  /** Seconds left at load time (server clock). */
  secondsRemaining: number;
}

export interface ExamResult extends QuizResult {
  state: "completed";
  incorrect: number;
  unanswered: number;
  /** True when the attempt was closed by the server because the time ran out. */
  autoSubmitted: boolean;
  accuracy: number | null;
}

export type StartExamResult = { ok: true; exam: ActiveExam } | { ok: false; code: QuizErrorCode; message: string; fieldErrors?: Record<string, string> };
export type LoadExamResult = { ok: true; exam: ActiveExam } | { ok: true; result: ExamResult } | { ok: false; code: QuizErrorCode; message: string };
export type SaveExamAnswerResult = { ok: true; answers: (number | null)[] } | { ok: false; code: QuizErrorCode | "completed"; message: string };
export type SubmitExamResult = { ok: true; result: ExamResult; alreadyCompleted: boolean } | { ok: false; code: QuizErrorCode; message: string };

export const EXAM_MESSAGES = {
  completed: "This exam has already been submitted. Your answers can no longer be changed.",
  expired: "Time is up — your exam was submitted with the answers you had saved.",
  notFound: "This exam could not be found.",
} as const;

// ---------------------------------------------------------------- start

export async function startExamForUser(ctx: QuizContext, raw: unknown, now: Date = new Date()): Promise<StartExamResult> {
  const parsed = examConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !(key in fieldErrors)) fieldErrors[key] = issue.message;
    }
    return fail("validation", fieldErrors);
  }
  // Same validation, generation, persistence and single usage charge as practice mode.
  const generated = await generateQuizForUser({ ...ctx, usageEntitlement: "exam" }, parsed.data);
  if (!generated.ok) return { ok: false, code: generated.code, message: generated.message, ...(generated.fieldErrors ? { fieldErrors: generated.fieldErrors } : {}) };
  const quiz = generated.quiz;
  try {
    const attempt = await createQuizAttempt(ctx.db, { quizId: quiz.id, userId: ctx.user.id, totalQuestions: quiz.questions.length });
    return { ok: true, exam: toActiveExam(quiz, attempt, now) };
  } catch {
    // The quiz row exists (and was charged, like any generated quiz); the student can start it from /quiz.
    return fail("unavailable", undefined, "Your exam was created but couldn't be started. Please try again from the quiz page.");
  }
}

// ---------------------------------------------------------------- load

export async function loadExamForUser(ctx: Pick<QuizContext, "user" | "db">, attemptIdRaw: unknown, now: Date = new Date()): Promise<LoadExamResult> {
  const loaded = await loadOwnAttempt(ctx, attemptIdRaw);
  if (!loaded.ok) return loaded;
  const { attempt, quiz, subject, mod } = loaded;
  if (attempt.completed_at) return { ok: true, result: toExamResult(quiz, attempt, subject, mod, false) };
  if (isExpired(attempt, now)) {
    // Time ran out while the student was away: close it from what was saved.
    const done = await finalize(ctx, quiz, attempt, answersFromGraded(attempt.answers, quiz.quiz_data.questions.length));
    if (!done.ok) return done;
    return { ok: true, result: toExamResult(quiz, done.attempt, subject, mod, !done.alreadyCompleted) };
  }
  return { ok: true, exam: toActiveExam({ ...quizMeta(quiz, subject, mod), questions: quiz.quiz_data.questions.map((q) => ({ question: q.question, options: q.options })) }, attempt, now) };
}

// ---------------------------------------------------------------- answer

export async function saveExamAnswerForUser(ctx: Pick<QuizContext, "user" | "db">, raw: unknown, now: Date = new Date()): Promise<SaveExamAnswerResult> {
  const parsed = examAnswerSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", undefined, "That answer couldn't be saved. Please try again.");
  const loaded = await loadOwnAttempt(ctx, parsed.data.attemptId);
  if (!loaded.ok) return loaded;
  const { attempt, quiz } = loaded;
  if (attempt.completed_at) return { ok: false, code: "completed", message: EXAM_MESSAGES.completed };
  if (isExpired(attempt, now)) return { ok: false, code: "completed", message: EXAM_MESSAGES.expired };
  const questions = quiz.quiz_data.questions;
  if (parsed.data.questionIndex >= questions.length) return fail("validation", undefined, "That question doesn't belong to this exam.");
  const next = answersFromGraded(attempt.answers, questions.length);
  next[parsed.data.questionIndex] = parsed.data.selected;
  // Stored in the existing graded shape; is_correct is recomputed at submission anyway.
  const { graded } = gradeAnswers(questions, next);
  try {
    const saved = await saveQuizAttemptProgress(ctx.db, attempt.id, graded);
    if (!saved) return { ok: false, code: "completed", message: EXAM_MESSAGES.completed };
    return { ok: true, answers: answersFromGraded(saved.answers, questions.length) };
  } catch {
    return fail("unavailable", undefined, "Your answer couldn't be saved. Check your connection and try again.");
  }
}

// ---------------------------------------------------------------- submit

export async function submitExamForUser(ctx: Pick<QuizContext, "user" | "db">, raw: unknown, now: Date = new Date()): Promise<SubmitExamResult> {
  const parsed = examSubmitSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", undefined, "Your exam couldn't be submitted. Please try again.");
  const loaded = await loadOwnAttempt(ctx, parsed.data.attemptId);
  if (!loaded.ok) return loaded;
  const { attempt, quiz, subject, mod } = loaded;
  if (attempt.completed_at) return { ok: true, alreadyCompleted: true, result: toExamResult(quiz, attempt, subject, mod, false) };
  const total = quiz.quiz_data.questions.length;
  const expired = isExpired(attempt, now, EXAM_GRACE_SECONDS);
  const saved = answersFromGraded(attempt.answers, total);
  const submitted = parsed.data.answers;
  // Inside the window a final client snapshot (same length) wins; otherwise the saved progress is authoritative.
  const finalAnswers = !expired && submitted && submitted.length === total ? submitted : saved;
  const done = await finalize(ctx, quiz, attempt, finalAnswers);
  if (!done.ok) return done;
  return { ok: true, alreadyCompleted: done.alreadyCompleted, result: toExamResult(quiz, done.attempt, subject, mod, expired && !done.alreadyCompleted) };
}

/** Most recent unfinished exam attempts (for "Resume" on /quiz). */
export async function listResumableExams(ctx: Pick<QuizContext, "user" | "db">, now: Date = new Date()): Promise<{ attemptId: string; quizId: string; createdAt: string; totalQuestions: number; secondsRemaining: number }[]> {
  try {
    const attempts = await listInProgressAttempts(ctx.db, { userId: ctx.user.id, limit: 5 });
    return attempts
      .filter((a) => !isExpired(a, now))
      .map((a) => ({ attemptId: a.id, quizId: a.quiz_id, createdAt: a.created_at, totalQuestions: a.total_questions, secondsRemaining: secondsRemaining(a, now) }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- helpers

type Loaded = { ok: true; attempt: QuizAttempt; quiz: Quiz; subject: Subject; mod: Module } | { ok: false; code: QuizErrorCode; message: string };

async function loadOwnAttempt(ctx: Pick<QuizContext, "user" | "db">, attemptIdRaw: unknown): Promise<Loaded> {
  const id = examSubmitSchema.shape.attemptId.safeParse(attemptIdRaw);
  if (!id.success) return fail("not_found", undefined, EXAM_MESSAGES.notFound);
  try {
    const attempt = await getQuizAttempt(ctx.db, id.data); // RLS: only the owner gets a row
    if (!attempt || attempt.user_id !== ctx.user.id) return fail("not_found", undefined, EXAM_MESSAGES.notFound);
    const quiz = await getQuiz(ctx.db, attempt.quiz_id);
    if (!quiz) return fail("not_found", undefined, EXAM_MESSAGES.notFound);
    const [subject, mod] = await Promise.all([getSubject(ctx.db, quiz.subject_id), getModule(ctx.db, quiz.module_id)]);
    if (!subject || !mod) return fail("unavailable");
    return { ok: true, attempt, quiz, subject, mod };
  } catch {
    return fail("unavailable");
  }
}

async function finalize(ctx: Pick<QuizContext, "db">, quiz: Quiz, attempt: QuizAttempt, answers: (number | null)[]): Promise<{ ok: true; attempt: QuizAttempt; alreadyCompleted: boolean } | { ok: false; code: QuizErrorCode; message: string }> {
  const { score, graded } = gradeAnswers(quiz.quiz_data.questions, answers);
  try {
    const done = await completeQuizAttemptOnce(ctx.db, attempt.id, { score, answers: graded });
    if (done) return { ok: true, attempt: done, alreadyCompleted: false };
    // Lost a race with another submission: return what was stored, never a second score.
    const current = await getQuizAttempt(ctx.db, attempt.id);
    if (current?.completed_at) return { ok: true, attempt: current, alreadyCompleted: true };
    return fail("unavailable", undefined, "We couldn't save your exam. Please try submitting again.");
  } catch {
    return fail("unavailable", undefined, "We couldn't save your exam. Please try submitting again.");
  }
}

export function deadlineOf(attempt: Pick<QuizAttempt, "created_at" | "total_questions">): Date {
  return new Date(new Date(attempt.created_at).getTime() + examDurationSeconds(attempt.total_questions) * 1000);
}
export function secondsRemaining(attempt: Pick<QuizAttempt, "created_at" | "total_questions">, now: Date): number {
  return Math.max(0, Math.floor((deadlineOf(attempt).getTime() - now.getTime()) / 1000));
}
export function isExpired(attempt: Pick<QuizAttempt, "created_at" | "total_questions">, now: Date, graceSeconds = 0): boolean {
  return now.getTime() > deadlineOf(attempt).getTime() + graceSeconds * 1000;
}

function toActiveExam(quiz: QuizMeta & { questions: ActiveQuestion[] }, attempt: QuizAttempt, now: Date): ActiveExam {
  return {
    ...quiz,
    attemptId: attempt.id,
    state: "in_progress",
    questions: quiz.questions,
    answers: answersFromGraded(attempt.answers, quiz.questions.length),
    startedAt: attempt.created_at,
    deadlineAt: deadlineOf(attempt).toISOString(),
    secondsRemaining: secondsRemaining(attempt, now),
  };
}

function toExamResult(quiz: Quiz, attempt: QuizAttempt, subject: Subject, mod: Module, autoSubmitted: boolean): ExamResult {
  const questions = quiz.quiz_data.questions;
  const answers = answersFromGraded(attempt.answers, questions.length);
  const g = gradeAnswers(questions, answers);
  return {
    ...quizMeta(quiz, subject, mod),
    state: "completed",
    attemptId: attempt.id,
    score: attempt.score,
    total: questions.length,
    percentage: g.percentage ?? 0,
    accuracy: g.percentage,
    answered: g.answered,
    incorrect: g.incorrect,
    unanswered: g.unanswered,
    autoSubmitted,
    completedAt: attempt.completed_at ?? attempt.created_at,
    questions: questions.map((q, i) => ({
      question: q.question,
      options: q.options,
      correctAnswer: q.correctAnswer,
      selected: answers[i],
      isCorrect: answers[i] === q.correctAnswer,
      explanation: q.explanation,
      topic: q.topic,
    })),
  };
}
