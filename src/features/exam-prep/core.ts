import {
  getStudentPerformanceAnalytics,
  type PerformanceContext,
} from "@/features/performance/core";
import { generateStudyPlan } from "@/features/study-planner/plan";
import type {
  ImportantQuestionFact,
  ResourceFact,
} from "@/features/study-planner/types";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { listPublishedQuestionsForProfile } from "@/lib/data/important-questions";
import { listPublishedDocumentsForProfile } from "@/lib/data/student-documents";

import {
  EXAM_PREP_IMPORTANT_QUESTIONS_LIMIT,
  EXAM_PREP_RESOURCES_LIMIT,
  EXAM_PREP_TREND_WINDOW,
} from "./constants";
import { resolveSelection, toSubjectOptions } from "./selection";
import type { ExamPrepWorkspace } from "./types";
import { buildWorkspace } from "./workspace";

/**
 * Exam-prep loader (Phase 14). Orchestration only:
 *
 *   session profile scope
 *     → subject tree (authorised subjects; the ONLY source of valid ids)
 *     → validate ?subject / ?module against it (never queried directly)
 *     → in parallel, existing bulk reads: published resources, published
 *       important questions, Phase 12A/13 analytics + trend
 *     → Phase 12C planner (pure, from the same inputs — no extra query)
 *     → workspace DTO
 *
 * Four queries in total (+ the 12A bulk set), none per module. Each
 * supporting read degrades independently; only a subject-tree failure is
 * fatal (there is nothing to select).
 */
export type ExamPrepContext = PerformanceContext;

export const EXAM_PREP_MESSAGES = {
  unavailable:
    "Your exam preparation workspace is temporarily unavailable. Please try again.",
} as const;

export type ExamPrepResult =
  { ok: true; workspace: ExamPrepWorkspace } | { ok: false; message: string };

type Params = Record<string, string | string[] | undefined>;

export async function getExamPrepWorkspace(
  ctx: ExamPrepContext,
  params: Params,
): Promise<ExamPrepResult> {
  const now = ctx.now ?? new Date();
  const scope = {
    scheme_id: ctx.profile.scheme_id,
    branch_id: ctx.profile.branch_id,
    semester_id: ctx.profile.semester_id,
  };
  if (!scope.scheme_id || !scope.branch_id || !scope.semester_id) {
    return { ok: true, workspace: emptyWorkspace(now) };
  }
  let tree;
  try {
    tree = await listSubjectsWithModules(ctx.db, {
      semesterId: scope.semester_id,
    });
  } catch {
    return { ok: false, message: EXAM_PREP_MESSAGES.unavailable };
  }
  // Same defensive scope rule as the important-questions/performance layers.
  const subjects = toSubjectOptions(
    tree.filter(
      (s) => s.scheme_id === scope.scheme_id && s.branch_id === scope.branch_id,
    ),
  );
  const selection = resolveSelection(params, subjects);

  const [resources, questions, perf] = await Promise.all([
    listPublishedDocumentsForProfile(ctx.db, scope, {
      limit: EXAM_PREP_RESOURCES_LIMIT,
    }).catch(() => null),
    listPublishedQuestionsForProfile(ctx.db, scope, {
      limit: EXAM_PREP_IMPORTANT_QUESTIONS_LIMIT,
    }).catch(() => null),
    getStudentPerformanceAnalytics(
      { ...ctx, now },
      { trendWindow: EXAM_PREP_TREND_WINDOW },
    ),
  ]);

  const iqFacts: ImportantQuestionFact[] | null = questions
    ? questions.map((q) => ({ subjectId: q.subject_id, moduleId: q.module_id }))
    : null;
  const resFacts: ResourceFact[] | null = resources
    ? resources.map((d) => ({ subjectId: d.subject_id, moduleId: d.module_id }))
    : null;
  const analytics = perf.ok ? perf.analytics : null;
  let plan = null;
  if (analytics) {
    try {
      plan = generateStudyPlan(
        {
          analytics,
          importantQuestions: iqFacts ?? [],
          resources: resFacts ?? [],
        },
        now,
      );
    } catch {
      plan = null;
    }
  }
  const workspace = buildWorkspace({
    subjects,
    selection,
    resources,
    resourcesTruncated: (resources?.length ?? 0) >= EXAM_PREP_RESOURCES_LIMIT,
    importantQuestions: iqFacts,
    importantQuestionsTruncated:
      (questions?.length ?? 0) >= EXAM_PREP_IMPORTANT_QUESTIONS_LIMIT,
    analytics,
    trend: perf.ok ? (perf.trend ?? null) : null,
    plan,
    now,
  });
  return { ok: true, workspace };
}

function emptyWorkspace(now: Date): ExamPrepWorkspace {
  return buildWorkspace({
    subjects: [],
    selection: { subject: null, module: null },
    resources: [],
    resourcesTruncated: false,
    importantQuestions: [],
    importantQuestionsTruncated: false,
    analytics: null,
    trend: null,
    plan: null,
    now,
  });
}
