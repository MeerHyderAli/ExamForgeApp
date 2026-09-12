import "server-only";

import type { SubjectWithModules } from "@/types";

import { listSubjectsWithModules } from "./academic";
import { DataError, type DbClient } from "./types";

const SOURCE_ROW_CAP = 5000;

/**
 * Performance analytics data layer (Phase 12A). Bulk, RLS-scoped reads that
 * return small typed rows for in-memory aggregation — no quiz payloads, no
 * answer bodies. Every query is additionally filtered by `user_id` so an
 * RLS misconfiguration could never widen the result set.
 */

/** One attempt with the quiz's academic scope (quiz payload excluded). */
export interface AttemptFact {
  readonly id: string;
  readonly quizId: string;
  readonly subjectId: string;
  readonly moduleId: string;
  readonly score: number;
  readonly totalQuestions: number;
  readonly createdAt: string;
  readonly completedAt: string | null;
}

export interface AnswerFact {
  readonly subjectId: string;
  readonly moduleId: string;
  readonly createdAt: string;
}

export interface SavedFact {
  readonly createdAt: string;
}

export interface PerformanceSourceData {
  readonly subjects: SubjectWithModules[];
  readonly attempts: AttemptFact[];
  readonly answers: AnswerFact[];
  readonly saved: SavedFact[];
  /**
   * True when any bulk read hit its row cap (5000, a documented backlog
   * item). Consumers that reason about history (trends) must then treat
   * results as incomplete rather than presenting them as full coverage.
   */
  readonly truncated: boolean;
  /**
   * Phase 18: completed attempts inside the trend horizon
   * (`completed_at > historySince`). Normally a filter over `attempts` (no
   * extra query); when the all-time read hit its cap a bounded, date-scoped,
   * newest-first read is issued instead so a long history cannot silently
   * drop recent quizzes. `historyTruncated` is true only when even that
   * bounded read hit the cap.
   */
  readonly historyAttempts: AttemptFact[];
  readonly historySince: string;
  readonly historyTruncated: boolean;
}

export interface AttemptFactOptions {
  /** Only attempts with `completed_at` strictly after this ISO instant, newest first. */
  readonly completedAfter?: string;
}

/**
 * All attempts of the user with the quiz's subject/module. Two bulk queries
 * (attempts + the user's quizzes without payloads) joined in memory; the
 * query count is constant regardless of how many quizzes exist.
 */
export async function listAttemptFacts(db: DbClient, userId: string, options: AttemptFactOptions = {}): Promise<AttemptFact[]> {
  const [attemptsRes, quizzesRes] = await Promise.all([
    options.completedAfter === undefined
      ? db.from("quiz_attempts").select("id, quiz_id, score, total_questions, created_at, completed_at").eq("user_id", userId).order("created_at", { ascending: true }).limit(SOURCE_ROW_CAP)
      : db
          .from("quiz_attempts")
          .select("id, quiz_id, score, total_questions, created_at, completed_at")
          .eq("user_id", userId)
          .gt("completed_at", options.completedAfter)
          .order("completed_at", { ascending: false })
          .limit(SOURCE_ROW_CAP),
    db.from("quizzes").select("id, subject_id, module_id").eq("user_id", userId).limit(SOURCE_ROW_CAP),
  ]);
  if (attemptsRes.error) throw new DataError(attemptsRes.error.message, attemptsRes.error.code);
  if (quizzesRes.error) throw new DataError(quizzesRes.error.message, quizzesRes.error.code);
  return joinAttemptScope(attemptsRes.data, quizzesRes.data);
}

type AttemptRow = { id: string; quiz_id: string; score: number; total_questions: number; created_at: string; completed_at: string | null };
type QuizScopeRow = { id: string; subject_id: string; module_id: string };

function joinAttemptScope(attempts: readonly AttemptRow[], quizzes: readonly QuizScopeRow[]): AttemptFact[] {
  const scope = new Map(quizzes.map((q) => [q.id, q]));
  const out: AttemptFact[] = [];
  for (const r of attempts) {
    const quiz = scope.get(r.quiz_id);
    if (!quiz) continue; // quiz not visible to this user → not their attempt
    out.push({
      id: r.id,
      quizId: r.quiz_id,
      subjectId: quiz.subject_id,
      moduleId: quiz.module_id,
      score: r.score,
      totalQuestions: r.total_questions,
      createdAt: r.created_at,
      completedAt: r.completed_at,
    });
  }
  return out;
}

/** Scope + timestamp of each generated answer (no bodies). */
export async function listAnswerFacts(db: DbClient, userId: string): Promise<AnswerFact[]> {
  const { data, error } = await db.from("generated_answers").select("subject_id, module_id, created_at").eq("user_id", userId).limit(SOURCE_ROW_CAP);
  if (error) throw new DataError(error.message, error.code);
  return data.map((r) => ({ subjectId: r.subject_id, moduleId: r.module_id, createdAt: r.created_at }));
}

/** Timestamp of each bookmark. */
export async function listSavedFacts(db: DbClient, userId: string): Promise<SavedFact[]> {
  const { data, error } = await db.from("saved_answers").select("created_at").eq("user_id", userId).limit(SOURCE_ROW_CAP);
  if (error) throw new DataError(error.message, error.code);
  return data.map((r) => ({ createdAt: r.created_at }));
}

/**
 * Everything the analytics core needs, in five parallel bulk queries
 * (subject tree, attempts, quizzes, answers, bookmarks). No per-subject or
 * per-module queries. `historySince` (Phase 18) bounds the trend horizon;
 * only when the all-time attempt read is capped does one extra bounded,
 * date-scoped read run (two queries incl. the quiz scope join).
 */
export async function loadPerformanceSourceData(db: DbClient, params: { userId: string; semesterId: string; historySince: string }): Promise<PerformanceSourceData> {
  const [subjects, attempts, answers, saved] = await Promise.all([
    listSubjectsWithModules(db, { semesterId: params.semesterId }),
    listAttemptFacts(db, params.userId),
    listAnswerFacts(db, params.userId),
    listSavedFacts(db, params.userId),
  ]);
  const attemptsCapped = attempts.length >= SOURCE_ROW_CAP;
  const truncated = attemptsCapped || answers.length >= SOURCE_ROW_CAP || saved.length >= SOURCE_ROW_CAP;
  const sinceMs = Date.parse(params.historySince);
  const inHorizon = (a: AttemptFact) => a.completedAt !== null && Date.parse(a.completedAt) > sinceMs;
  if (!attemptsCapped) {
    return { subjects, attempts, answers, saved, truncated, historyAttempts: attempts.filter(inHorizon), historySince: params.historySince, historyTruncated: false };
  }
  const historyAttempts = await listAttemptFacts(db, params.userId, { completedAfter: params.historySince });
  return { subjects, attempts, answers, saved, truncated, historyAttempts, historySince: params.historySince, historyTruncated: historyAttempts.length >= SOURCE_ROW_CAP };
}
