import type {
  PerformanceTrend,
  StudentPerformanceAnalytics,
} from "@/features/performance/types";
import { taskHref } from "@/features/study-planner/links";
import { rankModules } from "@/features/study-planner/priorities";
import type {
  ImportantQuestionFact,
  ResourceFact,
  StudyPlan,
  StudyPlanTask,
  StudyPriority,
} from "@/features/study-planner/types";
import type { StudentSafeDocument } from "@/types/document";

import {
  answersHref,
  importantQuestionsHref,
  PERFORMANCE_HREF,
  quizHref,
  savedAnswersHref,
  studentCornerHref,
  studyPlanHref,
} from "./links";
import { moduleLabel } from "./selection";
import type {
  ExamPrepImportantQuestions,
  ExamPrepNextStep,
  ExamPrepOverview,
  ExamPrepPerformance,
  ExamPrepQuickAction,
  ExamPrepResources,
  ExamPrepSelection,
  ExamPrepSubjectOption,
  ExamPrepWorkspace,
} from "./types";

/**
 * Pure workspace assembly (Phase 14). Inputs are the outputs of existing
 * systems; `null` for a supporting input means "that source failed" and
 * yields a degraded (never fabricated) section.
 */
export interface ExamPrepSource {
  readonly subjects: readonly ExamPrepSubjectOption[];
  readonly selection: ExamPrepSelection;
  readonly resources: readonly StudentSafeDocument[] | null;
  readonly resourcesTruncated: boolean;
  readonly importantQuestions: readonly ImportantQuestionFact[] | null;
  readonly importantQuestionsTruncated: boolean;
  readonly analytics: StudentPerformanceAnalytics | null;
  readonly trend: PerformanceTrend | null;
  readonly plan: StudyPlan | null;
  readonly now: Date;
}

const byNewest = (a: StudentSafeDocument, b: StudentSafeDocument) =>
  a.created_at === b.created_at
    ? a.id.localeCompare(b.id)
    : a.created_at < b.created_at
      ? 1
      : -1;

export function groupResources(
  docs: readonly StudentSafeDocument[] | null,
  sel: ExamPrepSelection,
  truncated: boolean,
): ExamPrepResources {
  if (!docs)
    return {
      scoped: [],
      subjectWide: [],
      general: [],
      pyqCount: 0,
      available: false,
      truncated,
    };
  const sorted = [...docs].sort(byNewest);
  const general = sorted.filter((d) => d.subject_id === null);
  let scoped: StudentSafeDocument[] = [];
  let subjectWide: StudentSafeDocument[] = [];
  if (sel.module && sel.subject) {
    scoped = sorted.filter(
      (d) => d.module_id === sel.module!.id && d.subject_id === sel.subject!.id,
    );
    subjectWide = sorted.filter(
      (d) => d.subject_id === sel.subject!.id && d.module_id !== sel.module!.id,
    );
  } else if (sel.subject) {
    scoped = sorted.filter((d) => d.subject_id === sel.subject!.id);
  }
  const pyqCount = [...scoped, ...subjectWide, ...general].filter(
    (d) => d.document_type === "pyq",
  ).length;
  return { scoped, subjectWide, general, pyqCount, available: true, truncated };
}

export function summarizeImportantQuestions(
  facts: readonly ImportantQuestionFact[] | null,
  sel: ExamPrepSelection,
  truncated: boolean,
): ExamPrepImportantQuestions {
  const href = importantQuestionsHref(sel.subject?.id, sel.module?.id);
  if (!facts)
    return {
      available: false,
      count: null,
      href,
      filteredByModule: sel.module !== null,
    };
  let count: number | null = null;
  if (!truncated && sel.subject) {
    count = facts.filter(
      (q) =>
        q.subjectId === sel.subject!.id &&
        (!sel.module || q.moduleId === sel.module.id),
    ).length;
  } else if (!truncated) {
    count = facts.length;
  }
  return {
    available: true,
    count,
    href,
    filteredByModule: sel.module !== null,
  };
}

export function selectPerformance(src: ExamPrepSource): ExamPrepPerformance {
  const { analytics, trend, selection: sel } = src;
  if (!analytics)
    return {
      available: false,
      subject: null,
      module: null,
      subjectTrend: null,
      moduleTrend: null,
      priority: null,
      hasActivity: false,
    };
  const subject = sel.subject
    ? (analytics.subjects.find((s) => s.subjectId === sel.subject!.id) ?? null)
    : null;
  const mod =
    sel.module && subject
      ? (subject.modules.find((m) => m.moduleId === sel.module!.id) ?? null)
      : null;
  const subjectTrend =
    trend && sel.subject
      ? (trend.subjectTrends.find((t) => t.subjectId === sel.subject!.id) ??
        null)
      : null;
  const moduleTrend =
    trend && sel.module
      ? ([...trend.improvingModules, ...trend.decliningModules].find(
          (t) => t.moduleId === sel.module!.id,
        ) ?? null)
      : null;
  // Planner priority is per module; a subject shows its most urgent module's priority (same ranking code as /study-plan).
  let priority: StudyPriority | null = null;
  if (subject) {
    const ranked = rankModules(
      [subject],
      src.importantQuestions ?? [],
      (src.resources ?? []).map((r): ResourceFact => ({
        subjectId: r.subject_id,
        moduleId: r.module_id,
      })),
      src.now,
    );
    const pick = mod
      ? ranked.find((m) => m.moduleId === mod.moduleId)
      : ranked[0];
    priority = pick?.priority ?? null;
  }
  const hasActivity = mod
    ? mod.attempts > 0 || mod.answersGenerated > 0
    : subject
      ? subject.attempts > 0 || subject.answersGenerated > 0
      : analytics.overview.totalQuizAttempts > 0 ||
        analytics.overview.answersGenerated > 0;
  return {
    available: true,
    subject,
    module: mod,
    subjectTrend,
    moduleTrend,
    priority,
    hasActivity,
  };
}

export function buildOverview(
  sel: ExamPrepSelection,
  perf: ExamPrepPerformance,
): ExamPrepOverview | null {
  if (!sel.subject) return null;
  const counts = sel.module ? perf.module : perf.subject;
  const trendSummary = sel.module ? perf.moduleTrend : perf.subjectTrend;
  const summary = sel.module
    ? "Focus on this module using important questions, study material, and practice quizzes."
    : "Work through this subject module by module: important questions first, then practice quizzes to check yourself.";
  return {
    subjectName: sel.subject.name,
    subjectCode: sel.subject.code,
    moduleLabel: moduleLabel(sel.module),
    summary,
    accuracy: counts?.accuracy ?? null,
    questionsAttempted: counts?.questionsAttempted ?? 0,
    status: counts?.status ?? null,
    trend: trendSummary?.trend ?? null,
    priority: perf.priority,
  };
}

const PLANNER_CTA: Record<StudyPlanTask["action"], string> = {
  practice_quiz: "Start",
  view_important_questions: "Start",
  review_answers: "Start",
  explore_subject: "Start",
};

/**
 * Deterministic next step. Priority order (spec §18):
 *  1. existing Study Planner task — the first plan task that matches the selection
 *     (module, then subject); with no selection the plan's global "start here"
 *  2. selected module/subject weakness (needs_improvement) → practice quiz
 *  3. important questions exist for the selection → review them
 *  4. study material exists for the selection → open it
 *  5. quiz (subject selected, nothing else applies)
 *  6. fallback exploration (Student Corner)
 */
export function chooseNextStep(
  src: ExamPrepSource,
  res: ExamPrepResources,
  iq: ExamPrepImportantQuestions,
  perf: ExamPrepPerformance,
): ExamPrepNextStep {
  const sel = src.selection;
  const fromTask = (task: StudyPlanTask): ExamPrepNextStep => ({
    source: "planner",
    title: task.title,
    reason: task.reason,
    href: taskHref(task.action, task.subjectId, task.moduleId),
    cta: PLANNER_CTA[task.action],
    priority: task.priority,
    task,
  });
  if (src.plan) {
    if (sel.subject) {
      const tasks = src.plan.tasks;
      const match =
        (sel.module
          ? tasks.find((t) => t.moduleId === sel.module!.id)
          : undefined) ?? tasks.find((t) => t.subjectId === sel.subject!.id);
      if (match) return fromTask(match);
    } else if (src.plan.startHere) {
      return fromTask(src.plan.startHere);
    }
  }
  if (sel.subject) {
    const focus = sel.module ? perf.module : perf.subject;
    const label = sel.module ? moduleLabel(sel.module) : sel.subject.name;
    if (focus && focus.status === "needs_improvement") {
      return {
        source: "module_weakness",
        title: `Practice ${label} again`,
        reason: `Your quiz accuracy here is ${focus.accuracy}% over ${focus.questionsAttempted} questions.`,
        href: quizHref(sel.subject.id, sel.module?.id),
        cta: "Take a quiz",
        priority: perf.priority,
        task: null,
      };
    }
    if (iq.available && (iq.count === null || iq.count > 0)) {
      return {
        source: "important_questions",
        title: `Review important questions — ${label}`,
        reason:
          iq.count === null
            ? "Important questions are available for your semester."
            : `${iq.count} published ${iq.count === 1 ? "question" : "questions"} for this selection.`,
        href: importantQuestionsHref(sel.subject.id, sel.module?.id),
        cta: "Review questions",
        priority: perf.priority,
        task: null,
      };
    }
    if (res.available && res.scoped.length > 0) {
      return {
        source: "study_material",
        title: `Study the material for ${label}`,
        reason: `${res.scoped.length} published ${res.scoped.length === 1 ? "resource" : "resources"} for this selection.`,
        href: studentCornerHref(sel.subject.id, sel.module?.id),
        cta: "Open resources",
        priority: perf.priority,
        task: null,
      };
    }
    return {
      source: "quiz",
      title: `Take a practice quiz on ${sel.subject.name}`,
      reason: "A quiz gives you a first measure of where you stand.",
      href: quizHref(sel.subject.id, sel.module?.id),
      cta: "Take a quiz",
      priority: perf.priority,
      task: null,
    };
  }
  return {
    source: "explore",
    title: "Choose a subject to start preparing",
    reason: "Pick a subject above, or browse your semester's resources.",
    href: studentCornerHref(),
    cta: "Explore Student Corner",
    priority: null,
    task: null,
  };
}

export function buildQuickActions(
  sel: ExamPrepSelection,
): ExamPrepQuickAction[] {
  const s = sel.subject?.id ?? null;
  const m = sel.module?.id ?? null;
  return [
    {
      id: "student_corner",
      label: "Student Corner",
      description: "Syllabus, previous year papers and study resources.",
      href: studentCornerHref(s, m),
    },
    {
      id: "important_questions",
      label: "Important Questions",
      description: "Module-wise questions worth preparing.",
      href: importantQuestionsHref(s, m),
    },
    {
      id: "quiz",
      label: "Quiz",
      description: "Practice with generated questions.",
      href: quizHref(s, m),
    },
    {
      id: "answers",
      label: "Answers",
      description: "Generate or revisit exam-ready answers.",
      href: answersHref(s, m),
    },
    {
      id: "saved_answers",
      label: "Saved answers",
      description: "Answers you marked for revision.",
      href: savedAnswersHref(s, m),
    },
    {
      id: "performance",
      label: "Performance",
      description: "Accuracy, trends and weak areas.",
      href: PERFORMANCE_HREF,
    },
    {
      id: "study_plan",
      label: "Study Plan",
      description: "Your ordered list of what to study next.",
      href: studyPlanHref(s, m),
    },
  ];
}

export function buildWorkspace(src: ExamPrepSource): ExamPrepWorkspace {
  const resources = groupResources(
    src.resources,
    src.selection,
    src.resourcesTruncated,
  );
  const importantQuestions = summarizeImportantQuestions(
    src.importantQuestions,
    src.selection,
    src.importantQuestionsTruncated,
  );
  const performance = selectPerformance(src);
  const degraded: ExamPrepWorkspace["degraded"] = [
    ...(src.resources === null ? (["resources"] as const) : []),
    ...(src.importantQuestions === null
      ? (["importantQuestions"] as const)
      : []),
    ...(src.analytics === null ? (["performance"] as const) : []),
  ];
  return {
    subjects: src.subjects,
    selection: src.selection,
    overview: buildOverview(src.selection, performance),
    resources,
    importantQuestions,
    performance,
    savedAnswers: {
      count: src.analytics ? src.analytics.overview.savedAnswers : null,
      href: savedAnswersHref(src.selection.subject?.id, src.selection.module?.id),
    },
    nextStep: chooseNextStep(src, resources, importantQuestions, performance),
    quickActions: buildQuickActions(src.selection),
    degraded,
  };
}
