import "server-only";

import { getStudentPerformanceAnalytics, type PerformanceContext } from "@/features/performance/core";
import { READINESS_TREND_WINDOW } from "@/features/readiness/constants";
import { computeExamReadiness } from "@/features/readiness/core";
import { generateStudyPlan } from "@/features/study-planner/plan";
import {
  AIError,
  AIInputError,
  AIProvidersUnavailableError,
  checkAiUsage,
  generateAssistantReply,
  recordAiUsage,
  type AiUsageStatus,
  type AssistantResponse,
} from "@/lib/ai";
import { getAiRuntime, type AiRuntime } from "@/lib/ai/factory";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { listPublishedQuestionsForProfile } from "@/lib/data/important-questions";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { listPublishedDocumentsForProfile } from "@/lib/data/student-documents";
import { academicContextFromParams, type SearchParamsLike } from "@/lib/navigation/academic-context";
import type { Profile } from "@/types";

import { ASSISTANT_HISTORY_MAX, ASSISTANT_IQ_READ_LIMIT, ASSISTANT_MESSAGE_MAX, ASSISTANT_RESOURCE_READ_LIMIT } from "./constants";
import { buildTrustedContext, detectIntents, mapActions, starterPromptsFor, toSubjectOptions } from "./context";
import { ASSISTANT_ERROR_MESSAGES, type AssistantErrorCode } from "./errors";
import { assistantTurnSchema } from "./schemas";
import type { AssistantPageModel, AssistantResult, AssistantSelection, AssistantSubjectOption } from "./types";

/**
 * Phase 20 — assistant orchestration (framework-free; `actions.ts` is the
 * "use server" wrapper). Per turn:
 *
 *   Zod (message/history/subject/module ids)
 *     → authorised subject tree (the ONLY source of valid ids; Phase 17 validation)
 *     → intent detection → load ONLY the trusted sections the message needs,
 *       all through existing loaders (12A analytics → readiness/planner, IQ view,
 *       Student Corner view) — no new query patterns, no per-module reads
 *     → usage check ("answer" bucket, shared with Ask — no second quota system)
 *     → Phase 6 runtime (structured, validated) → server-built hrefs
 *     → record usage only after a successful generation.
 *
 * Nothing is persisted: the first version is intentionally non-persistent
 * (history is client-held, bounded and treated as untrusted data).
 */

export interface AssistantContext {
  user: { id: string };
  profile: Profile;
  db: PerformanceContext["db"];
  runtime?: AiRuntime;
  now?: Date;
  log?: (event: string, data: Record<string, unknown>) => void;
}

const scopeOf = (p: Profile) => ({ scheme_id: p.scheme_id, branch_id: p.branch_id, semester_id: p.semester_id });

async function loadSubjects(ctx: AssistantContext): Promise<AssistantSubjectOption[]> {
  const scope = scopeOf(ctx.profile);
  if (!scope.scheme_id || !scope.branch_id || !scope.semester_id) return [];
  const tree = await listSubjectsWithModules(ctx.db, { semesterId: scope.semester_id });
  return toSubjectOptions(tree.filter((s) => s.scheme_id === scope.scheme_id && s.branch_id === scope.branch_id));
}

function resolve(params: SearchParamsLike, subjects: readonly AssistantSubjectOption[]): AssistantSelection {
  const r = academicContextFromParams(params, subjects);
  return { subject: r.subject, module: r.module };
}

/** Server-rendered initial state for /assistant. Never throws for supporting data. */
export async function getAssistantPageModel(ctx: AssistantContext, params: SearchParamsLike): Promise<AssistantPageModel> {
  const subjects = await loadSubjects(ctx).catch(() => [] as AssistantSubjectOption[]);
  const selection = resolve(params, subjects);
  const usage = await checkAiUsage(ctx.db, ctx.user.id, "answer", (ctx.runtime ?? getAiRuntime()).config).catch(() => null);
  return { subjects, selection, starterPrompts: starterPromptsFor(selection), usage };
}

export async function answerAssistantTurn(ctx: AssistantContext, raw: unknown): Promise<AssistantResult> {
  const { user, profile, db } = ctx;
  const log = ctx.log ?? ((event, data) => console.error(`[assistant] ${event}`, data));
  const now = ctx.now ?? new Date();

  const parsed = assistantTurnSchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const input = parsed.data;

  // --- academic scope (URL/client ids are never queried directly) -----------
  let subjects: AssistantSubjectOption[];
  try {
    subjects = await loadSubjects(ctx);
  } catch (err) {
    log("subjects_failed", { userId: user.id, error: describe(err) });
    return fail("unavailable");
  }
  const selection = resolve({ subject: input.subjectId ?? undefined, module: input.moduleId ?? undefined }, subjects);
  if (input.subjectId && !selection.subject) return fail("academic_mismatch");

  // --- trusted context (intent-driven, existing loaders only) --------------
  const intents = detectIntents(input.message);
  const needProgress = intents.has("progress") || intents.has("plan");
  const scope = scopeOf(profile);
  const [academic, perf, questions, resources] = await Promise.all([
    getProfileWithAcademics(db, user.id).then((p) => p?.academic ?? null).catch(() => null),
    needProgress ? getStudentPerformanceAnalytics({ db, user, profile, now }, { trendWindow: READINESS_TREND_WINDOW }) : Promise.resolve(null),
    intents.has("questions") || intents.has("plan") ? listPublishedQuestionsForProfile(db, scope, { limit: ASSISTANT_IQ_READ_LIMIT, ...(selection.subject ? { subjectId: selection.subject.id } : {}) }).catch(() => null) : Promise.resolve(null),
    intents.has("resources") || intents.has("plan") ? listPublishedDocumentsForProfile(db, scope, { limit: ASSISTANT_RESOURCE_READ_LIMIT }).catch(() => null) : Promise.resolve(null),
  ]);
  const analytics = perf?.ok ? perf.analytics : null;
  const trend = perf?.ok ? (perf.trend ?? null) : null;
  const readiness = analytics ? computeExamReadiness(analytics, trend, { subjectId: selection.subject?.id ?? null, moduleId: selection.module?.id ?? null }, { complete: trend ? trend.complete : true, now }) : null;
  let plan = null;
  if (analytics && intents.has("plan")) {
    try {
      plan = generateStudyPlan({ analytics, importantQuestions: (questions ?? []).map((q) => ({ subjectId: q.subject_id, moduleId: q.module_id })), resources: (resources ?? []).map((d) => ({ subjectId: d.subject_id, moduleId: d.module_id })) }, now);
    } catch {
      plan = null;
    }
  }
  const trusted = buildTrustedContext({
    selection,
    academic: academic ? { scheme: academic.scheme?.name ?? null, branch: academic.branch?.name ?? null, semester: academic.semester?.number ?? null } : null,
    intents,
    analytics,
    readiness,
    plan,
    importantQuestions: intents.has("questions") ? questions : null,
    resources: intents.has("resources") ? resources : null,
  });

  // --- usage (shared "answer" bucket; existing semantics) -----------------
  const runtime = ctx.runtime ?? getAiRuntime();
  let usage: AiUsageStatus;
  try {
    usage = await checkAiUsage(db, user.id, "answer", runtime.config);
  } catch (err) {
    log("usage_check_failed", { userId: user.id, error: describe(err) });
    return fail("unavailable");
  }
  if (!usage.allowed) return { ...fail("limit_reached"), usage };

  // --- model (Phase 6 abstraction only; output validated by schema) --------
  let response: AssistantResponse;
  try {
    const { data } = await generateAssistantReply({ message: input.message, history: input.history, context: trusted.text }, runtime);
    response = data;
  } catch (err) {
    return { ...fail(mapAiError(err)), usage };
  }

  try {
    await recordAiUsage(db, user.id, "answer");
    const used = usage.used + 1;
    usage = { ...usage, used, remaining: Math.max(0, usage.limit - used), allowed: used < usage.limit };
  } catch (err) {
    log("usage_record_failed", { userId: user.id, error: describe(err) });
  }

  return {
    ok: true,
    usage,
    reply: {
      message: response.message,
      actions: mapActions(response.actions, selection),
      sources: trusted.sources,
      createdAt: now.toISOString(),
    },
  };
}

export { ASSISTANT_HISTORY_MAX, ASSISTANT_MESSAGE_MAX };

function fail(code: AssistantErrorCode): Extract<AssistantResult, { ok: false }> {
  return { ok: false, code, message: ASSISTANT_ERROR_MESSAGES[code] };
}

function mapAiError(err: unknown): AssistantErrorCode {
  if (err instanceof AIInputError) return "validation";
  if (err instanceof AIProvidersUnavailableError) return err.attempts.length > 0 && err.attempts.every((a) => a.kind === "timeout") ? "ai_timeout" : "ai_unavailable";
  if (err instanceof AIError) return err.kind === "timeout" ? "ai_timeout" : err.kind === "configuration" ? "ai_config" : "ai_unavailable";
  return "ai_unavailable";
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : String(err).slice(0, 200);
}
