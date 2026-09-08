import "server-only";

import {
  AIError,
  AIInputError,
  AIProvidersUnavailableError,
  checkAiUsage,
  generateAnswer,
  recordAiUsage,
  type AiUsageStatus,
  type AnswerResponse,
} from "@/lib/ai";
import { getAiRuntime, type AiRuntime } from "@/lib/ai/factory";
import { getModule, getSubject, listModules } from "@/lib/data/academic";
import { createGeneratedAnswer } from "@/lib/data/answers";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { saveAnswer, unsaveAnswer } from "@/lib/data/saved-answers";
import type { DbClient } from "@/lib/data/types";
import type { AcademicProfile, AnswerMarks, AnswerMode, Module, Profile, Subject } from "@/types";

import { ASK_ERROR_MESSAGES, type AskErrorCode } from "./errors";
import { askSchema, type AskFieldErrors } from "./schemas";

/**
 * Ask AI core — framework-free so it can be unit-tested with an injected
 * context. `actions.ts` is the thin "use server" wrapper that resolves the
 * session/profile/client and calls into here.
 *
 * Flow: Zod → academic integrity (subject ∈ user's semester, module ∈
 * subject) → usage check → AI abstraction → persist → record usage.
 *
 * Usage accounting: recorded only after a successful generation, so
 * provider failures never consume quota. A persistence failure after a
 * successful generation still returns the answer (`persisted: false`) and
 * still counts — the user received AI output.
 */

/** Everything the core needs, resolved by the caller from the request. */
export interface AskContext {
  user: { id: string };
  profile: Profile;
  db: DbClient;
  /** Test hook; production uses the process-wide runtime. */
  runtime?: AiRuntime;
  /** Test hook; production uses console. */
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface AskContextSummary {
  subject: Pick<Subject, "id" | "name" | "code">;
  module: Pick<Module, "id" | "name" | "number">;
}

export interface GeneratedAnswerView {
  /** Row id when persisted; null when saving failed. */
  id: string | null;
  persisted: boolean;
  question: string;
  mode: AnswerMode;
  marks: AnswerMarks | null;
  answer: AnswerResponse;
  context: AskContextSummary;
  createdAt: string;
}

export type AskResult =
  | { ok: true; result: GeneratedAnswerView; usage: AiUsageStatus }
  | { ok: false; code: AskErrorCode; message: string; fieldErrors?: AskFieldErrors; usage?: AiUsageStatus };

export async function generateAnswerForUser(ctx: AskContext, raw: unknown): Promise<AskResult> {
  const { user, profile, db } = ctx;
  const log = ctx.log ?? ((event, data) => console.error(`[ask] ${event}`, data));

  const parsed = askSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: AskFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !(key in fieldErrors)) {
        fieldErrors[key as keyof AskFieldErrors] = issue.message;
      }
    }
    return fail("validation", fieldErrors);
  }
  const input = parsed.data;
  const marks: AnswerMarks | null = input.mode === "exam" ? input.marks : null;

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
    usage = await checkAiUsage(db, user.id, "answer");
  } catch (err) {
    // Most common cause: the `ai_usage` migration hasn't been applied.
    log("usage_check_failed", { userId: user.id, error: describe(err) });
    return fail("unavailable");
  }
  if (!usage.allowed) return { ...fail("limit_reached"), usage };

  // --- AI generation (through the Phase 6 abstraction only) ----------------
  let answer: AnswerResponse;
  try {
    const { data } = await generateAnswer(
      {
        question: input.question,
        mode: input.mode,
        // Learn mode is not marks-calibrated; nothing is sent to the prompt.
        ...(marks !== null ? { marks } : {}),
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
    answer = data;
  } catch (err) {
    return { ...fail(mapAiError(err)), usage };
  }

  // --- persist + record usage ---------------------------------------------
  let id: string | null = null;
  let createdAt = new Date().toISOString();
  try {
    const row = await createGeneratedAnswer(db, {
      user_id: user.id,
      subject_id: subject.id,
      module_id: mod.id,
      question: input.question,
      answer: answer.content,
      marks,
      mode: input.mode,
    });
    id = row.id;
    createdAt = row.created_at;
  } catch (err) {
    // Generation succeeded — return the answer rather than discarding it.
    log("persist_failed", { userId: user.id, error: describe(err) });
  }
  try {
    await recordAiUsage(db, user.id, "answer");
    const used = usage.used + 1;
    usage = { ...usage, used, remaining: Math.max(0, usage.limit - used), allowed: used < usage.limit };
  } catch (err) {
    // Never fail a successful generation on accounting; just log it.
    log("usage_record_failed", { userId: user.id, error: describe(err) });
  }

  return {
    ok: true,
    usage,
    result: {
      id,
      persisted: id !== null,
      question: input.question,
      mode: input.mode,
      marks,
      answer,
      createdAt,
      context: {
        subject: { id: subject.id, name: subject.name, code: subject.code },
        module: { id: mod.id, name: mod.name, number: mod.number },
      },
    },
  };
}

// ---------------------------------------------------------------------------

export type ListResult<T> = { ok: true; items: T[] } | { ok: false; message: string };

/** Modules for a subject, only if the subject is in the user's semester. */
export async function listModulesForProfile(
  ctx: Pick<AskContext, "profile" | "db">,
  subjectId: string
): Promise<ListResult<Module>> {
  const id = askSchema.options[0].shape.subjectId.safeParse(subjectId);
  if (!id.success) return { ok: false, message: ASK_ERROR_MESSAGES.validation };
  try {
    const subject = await getSubject(ctx.db, id.data);
    if (!subjectBelongsToProfile(subject, ctx.profile)) {
      return { ok: false, message: ASK_ERROR_MESSAGES.academic_mismatch };
    }
    return { ok: true, items: await listModules(ctx.db, { subjectId: id.data }) };
  } catch {
    return { ok: false, message: ASK_ERROR_MESSAGES.unavailable };
  }
}

export type ToggleSaveResult = { ok: true; saved: boolean } | { ok: false; message: string };

/** Idempotent bookmark toggle. RLS restricts it to the user's own answers. */
export async function toggleSavedAnswer(
  ctx: Pick<AskContext, "user" | "db">,
  input: { generatedAnswerId: string; saved: boolean }
): Promise<ToggleSaveResult> {
  const id = askSchema.options[0].shape.subjectId.safeParse(input.generatedAnswerId);
  if (!id.success) return { ok: false, message: ASK_ERROR_MESSAGES.validation };
  try {
    if (input.saved) {
      // The unique constraint makes a repeat click a no-op, not a duplicate.
      await saveAnswer(ctx.db, { userId: ctx.user.id, generatedAnswerId: id.data });
    } else {
      await unsaveAnswer(ctx.db, { userId: ctx.user.id, generatedAnswerId: id.data });
    }
    return { ok: true, saved: input.saved };
  } catch {
    return { ok: false, message: "We couldn't update your saved answers. Please try again." };
  }
}

// ---------------------------------------------------------------------------

function subjectBelongsToProfile(subject: Subject | null, profile: Profile): subject is Subject {
  return (
    !!subject &&
    subject.is_active &&
    subject.scheme_id === profile.scheme_id &&
    subject.branch_id === profile.branch_id &&
    subject.semester_id === profile.semester_id
  );
}

function fail(code: AskErrorCode, fieldErrors?: AskFieldErrors): Extract<AskResult, { ok: false }> {
  return { ok: false, code, message: ASK_ERROR_MESSAGES[code], ...(fieldErrors ? { fieldErrors } : {}) };
}

function mapAiError(err: unknown): AskErrorCode {
  if (err instanceof AIInputError) return "validation";
  if (err instanceof AIProvidersUnavailableError) {
    // Every provider failed. If they all timed out, say so — the user's
    // best move is different ("try again" vs. "wait a bit").
    return err.attempts.length > 0 && err.attempts.every((a) => a.kind === "timeout") ? "ai_timeout" : "ai_unavailable";
  }
  if (err instanceof AIError) {
    switch (err.kind) {
      case "timeout":
        return "ai_timeout";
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
