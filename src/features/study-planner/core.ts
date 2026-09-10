import { getStudentPerformanceAnalytics, type PerformanceContext } from "@/features/performance/core";
import { listPublishedQuestionsForProfile } from "@/lib/data/important-questions";
import { listPublishedDocumentsForProfile } from "@/lib/data/student-documents";

import { IMPORTANT_QUESTIONS_FETCH_LIMIT, RESOURCES_FETCH_LIMIT } from "./constants";
import { generateStudyPlan } from "./plan";
import type { ImportantQuestionFact, ResourceFact, StudyPlan } from "./types";

/**
 * Study planner core (Phase 12C).
 *
 * Data: Phase 12A analytics (scoped to the session profile) + two existing
 * student-safe bulk reads (published important questions, published
 * resources — both already filtered by scheme/branch/semester and RLS). The
 * three loads run in parallel; the two supporting reads degrade to `[]` on
 * failure (tasks that depend on them are simply omitted), while an analytics
 * failure fails the whole plan.
 */
export type StudyPlanContext = PerformanceContext;

export const STUDY_PLAN_MESSAGES = {
  unavailable: "We couldn't build your study plan right now. Please try again.",
} as const;

export type StudyPlanResult = { ok: true; plan: StudyPlan; degraded: boolean } | { ok: false; message: string };

export async function getMyStudyPlan(ctx: StudyPlanContext): Promise<StudyPlanResult> {
  const now = ctx.now ?? new Date();
  const scope = { scheme_id: ctx.profile.scheme_id, branch_id: ctx.profile.branch_id, semester_id: ctx.profile.semester_id };
  const [analytics, iq, res] = await Promise.all([
    getStudentPerformanceAnalytics({ ...ctx, now }),
    listPublishedQuestionsForProfile(ctx.db, scope, { limit: IMPORTANT_QUESTIONS_FETCH_LIMIT }).then(
      (rows): ImportantQuestionFact[] | null => rows.map((q) => ({ subjectId: q.subject_id, moduleId: q.module_id })),
      () => null
    ),
    listPublishedDocumentsForProfile(ctx.db, scope, { limit: RESOURCES_FETCH_LIMIT }).then(
      (rows): ResourceFact[] | null => rows.map((d) => ({ subjectId: d.subject_id, moduleId: d.module_id })),
      () => null
    ),
  ]);
  if (!analytics.ok) return { ok: false, message: STUDY_PLAN_MESSAGES.unavailable };
  try {
    const plan = generateStudyPlan({ analytics: analytics.analytics, importantQuestions: iq ?? [], resources: res ?? [] }, now);
    return { ok: true, plan, degraded: iq === null || res === null };
  } catch {
    return { ok: false, message: STUDY_PLAN_MESSAGES.unavailable };
  }
}
