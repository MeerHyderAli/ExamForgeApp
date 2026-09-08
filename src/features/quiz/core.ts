import "server-only";

import {
  AIError,
  AIInputError,
  AIProvidersUnavailableError,
  checkAiUsage,
  generateQuiz,
  recordAiUsage,
  type AiUsageStatus,
} from "@/lib/ai";
import { getAiRuntime, type AiRuntime } from "@/lib/ai/factory";
import { getModule, getSubject } from "@/lib/data/academic";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { completeQuizAttempt, createQuiz, createQuizAttempt, getQuiz } from "@/lib/data/quizzes";
import type { DbClient } from "@/lib/data/types";
import type {
  AcademicProfile,
  Module,
  Profile,
  Quiz,
  QuizAttemptAnswer,
  QuizDifficulty,
  QuizQuestion,
  Subject,
} from "@/types";

import { QUIZ_ERROR_MESSAGES, type QuizErrorCode } from "./errors";
import { quizConfigSchema, quizSubmissionSchema } from "./schemas";

/**
 * Quiz core — framework-free (same split as Phase 7 `answers/generate.ts`).
 *
 * Generation: Zod → academic integrity → usage check → Phase 6 `generateQuiz`
 * (Gemini → Groq → OpenRouter; response already Zod-validated for exact
 * count / 4 distinct options / index 0–3 / explanation) → persist quiz →
 * record usage. Quota is consumed ONLY after a durable quiz row exists:
 * provider failures, malformed output and DB failures are all free.
 *
 * Scoring: the client only ever receives questions + options for an active
 * quiz. On submit the server reloads the quiz (RLS: own rows only),
 * compares indexes, computes the score and stores the attempt.
 */

export interface QuizContext {
  user: { id: string };
  profile: Profile;
  db: DbClient;
  runtime?: AiRuntime;
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface QuizMeta {
  id: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  createdAt: string;
  subject: Pick<Subject, "id" | "name" | "code">;
  module: Pick<Module, "id" | "name" | "number">;
}

/** What the active-quiz client is allowed to see: NO answer keys. */
export interface ActiveQuestion {
  question: string;
  options: string[];
}
export interface ActiveQuiz extends QuizMeta {
  questions: ActiveQuestion[];
}

export interface ReviewQuestion extends ActiveQuestion {
  correctAnswer: number;
  selected: number | null;
  isCorrect: boolean;
  explanation: string;
  topic: string;
}
export interface QuizResult extends QuizMeta {
  attemptId: string;
  score: number;
  total: number;
  percentage: number;
  answered: number;
  completedAt: string;
  questions: ReviewQuestion[];
}

export type GenerateQuizResult =
  | { ok: true; quiz: ActiveQuiz; usage: AiUsageStatus }
  | { ok: false; code: QuizErrorCode; message: string; fieldErrors?: Record<string, string>; usage?: AiUsageStatus };

export type SubmitQuizResult = { ok: true; result: QuizResult } | { ok: false; code: QuizErrorCode; message: string };

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export async function generateQuizForUser(ctx: QuizContext, raw: unknown): Promise<GenerateQuizResult> {
  const { user, profile, db } = ctx;
  const log = ctx.log ?? ((event, data) => console.error(`[quiz] ${event}`, data));

  const parsed = quizConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !(key in fieldErrors)) fieldErrors[key] = issue.message;
    }
    return fail("validation", fieldErrors);
  }
  const input = parsed.data;

  // --- academic integrity (never trust client ids) -------------------------
  let subject: Subject | null;
  let mod: Module | null;
  let academic: AcademicProfile | null = null;
  try {
    [subject, mod, academic] = await Promise.all([
      getSubject(db, input.subjectId),
      getModule(db, input.moduleId),
      getProfileWithAcademics(db, user.id).then((p) => p?.academic ?? null),
    ]);
  } catch (err) {
    log("academic_lookup_failed", { userId: user.id, error: describe(err) });
    return fail("unavailable");
  }
  if (!subjectBelongsToProfile(subject, profile) || !mod || mod.subject_id !== subject.id) {
    return fail("academic_mismatch");
  }

  // --- usage limit ---------------------------------------------------------
  let usage: AiUsageStatus;
  try {
    usage = await checkAiUsage(db, user.id, "quiz");
  } catch (err) {
    log("usage_check_failed", { userId: user.id, error: describe(err) });
    return fail("unavailable");
  }
  if (!usage.allowed) return { ...fail("limit_reached"), usage };

  // --- AI generation (Phase 6 abstraction; response is Zod-validated) ------
  let questions: QuizQuestion[];
  try {
    const { data } = await generateQuiz(
      {
        difficulty: input.difficulty,
        questionCount: input.questionCount,
        context: {
          scheme: academic?.scheme?.name,
          branch: academic?.branch?.code ?? academic?.branch?.name,
          semester: academic?.semester?.number,
          subject: subject.code ? `${subject.name} (${subject.code})` : subject.name,
          module: `Module ${mod.number}: ${mod.name}`,
        },
      },
      ctx.runtime ?? getAiRuntime()
    );
    questions = data.questions;
  } catch (err) {
    return { ...fail(mapAiError(err)), usage };
  }

  // --- persist (must succeed before anything is shown or charged) ----------
  let quiz: Quiz;
  try {
    quiz = await createQuiz(db, {
      user_id: user.id,
      subject_id: subject.id,
      module_id: mod.id,
      difficulty: input.difficulty,
      question_count: questions.length,
      quiz_data: { questions },
    });
  } catch (err) {
    // No durable quiz → nothing to score later → fail safely, no quota used.
    log("persist_failed", { userId: user.id, error: describe(err) });
    return { ...fail("unavailable"), usage };
  }
  try {
    await recordAiUsage(db, user.id, "quiz");
    const used = usage.used + 1;
    usage = { ...usage, used, remaining: Math.max(0, usage.limit - used), allowed: used < usage.limit };
  } catch (err) {
    log("usage_record_failed", { userId: user.id, error: describe(err) });
  }

  return { ok: true, usage, quiz: toActiveQuiz(quiz, subject, mod) };
}

// ---------------------------------------------------------------------------
// Loading an active quiz (answer keys stripped)
// ---------------------------------------------------------------------------

export async function loadActiveQuiz(
  ctx: Pick<QuizContext, "db">,
  quizId: string
): Promise<{ ok: true; quiz: ActiveQuiz } | { ok: false; code: QuizErrorCode; message: string }> {
  const id = quizSubmissionSchema.shape.quizId.safeParse(quizId);
  if (!id.success) return fail("not_found");
  try {
    const quiz = await getQuiz(ctx.db, id.data); // RLS: null if not mine
    if (!quiz) return fail("not_found");
    const [subject, mod] = await Promise.all([getSubject(ctx.db, quiz.subject_id), getModule(ctx.db, quiz.module_id)]);
    if (!subject || !mod) return fail("unavailable");
    return { ok: true, quiz: toActiveQuiz(quiz, subject, mod) };
  } catch {
    return fail("unavailable");
  }
}

// ---------------------------------------------------------------------------
// Submission + server-side scoring
// ---------------------------------------------------------------------------

export async function submitQuizForUser(ctx: Pick<QuizContext, "user" | "db">, raw: unknown): Promise<SubmitQuizResult> {
  const parsed = quizSubmissionSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", undefined, "Your answers couldn't be read. Please try again.");
  const { quizId, answers } = parsed.data;

  let quiz: Quiz | null;
  let subject: Subject | null;
  let mod: Module | null;
  try {
    quiz = await getQuiz(ctx.db, quizId); // RLS: only the owner gets a row
    if (!quiz) return fail("not_found");
    [subject, mod] = await Promise.all([getSubject(ctx.db, quiz.subject_id), getModule(ctx.db, quiz.module_id)]);
  } catch {
    return fail("unavailable");
  }
  if (!subject || !mod) return fail("unavailable");

  const questions = quiz.quiz_data.questions;
  if (answers.length !== questions.length) {
    return fail("validation", undefined, "Your answers don't match this quiz. Please reload and try again.");
  }

  // Authoritative scoring.
  const graded: QuizAttemptAnswer[] = [];
  let score = 0;
  questions.forEach((q, i) => {
    const selected = answers[i];
    if (selected === null) return;
    const isCorrect = selected === q.correctAnswer;
    if (isCorrect) score++;
    graded.push({ question_index: i, selected_option: selected, is_correct: isCorrect });
  });

  let attemptId: string;
  let completedAt: string;
  try {
    const attempt = await createQuizAttempt(ctx.db, { quizId: quiz.id, userId: ctx.user.id, totalQuestions: questions.length });
    const done = await completeQuizAttempt(ctx.db, attempt.id, { score, answers: graded });
    attemptId = done.id;
    completedAt = done.completed_at ?? new Date().toISOString();
  } catch {
    return fail("unavailable", undefined, "We couldn't save your attempt. Please try submitting again.");
  }

  return {
    ok: true,
    result: {
      ...meta(quiz, subject, mod),
      attemptId,
      score,
      total: questions.length,
      percentage: Math.round((score / questions.length) * 100),
      answered: graded.length,
      completedAt,
      questions: questions.map((q, i) => ({
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        selected: answers[i],
        isCorrect: answers[i] === q.correctAnswer,
        explanation: q.explanation,
        topic: q.topic,
      })),
    },
  };
}

// ---------------------------------------------------------------------------

function meta(quiz: Quiz, subject: Subject, mod: Module): QuizMeta {
  return {
    id: quiz.id,
    difficulty: quiz.difficulty,
    questionCount: quiz.question_count,
    createdAt: quiz.created_at,
    subject: { id: subject.id, name: subject.name, code: subject.code },
    module: { id: mod.id, name: mod.name, number: mod.number },
  };
}

/** Strips correctAnswer / explanation / topic — the client must not get them mid-attempt. */
function toActiveQuiz(quiz: Quiz, subject: Subject, mod: Module): ActiveQuiz {
  return {
    ...meta(quiz, subject, mod),
    questions: quiz.quiz_data.questions.map((q) => ({ question: q.question, options: q.options })),
  };
}

function subjectBelongsToProfile(subject: Subject | null, profile: Profile): subject is Subject {
  return (
    !!subject &&
    subject.is_active &&
    subject.scheme_id === profile.scheme_id &&
    subject.branch_id === profile.branch_id &&
    subject.semester_id === profile.semester_id
  );
}

function fail(code: QuizErrorCode, fieldErrors?: Record<string, string>, message?: string) {
  return {
    ok: false as const,
    code,
    message: message ?? QUIZ_ERROR_MESSAGES[code],
    ...(fieldErrors ? { fieldErrors } : {}),
  };
}

function mapAiError(err: unknown): QuizErrorCode {
  if (err instanceof AIInputError) return "validation";
  if (err instanceof AIProvidersUnavailableError) {
    return err.attempts.length > 0 && err.attempts.every((a) => a.kind === "timeout") ? "ai_timeout" : "ai_unavailable";
  }
  if (err instanceof AIError) {
    switch (err.kind) {
      case "timeout":
        return "ai_timeout";
      case "response":
        return "ai_invalid";
      case "configuration":
        return "ai_config";
      default:
        return "ai_unavailable";
    }
  }
  return "ai_unavailable";
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : String(err).slice(0, 200);
}
