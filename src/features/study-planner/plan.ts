import type { StudentPerformanceAnalytics } from "@/features/performance/types";

import { MAX_PLAN_TASKS, MAX_TASKS_PER_SUBJECT } from "./constants";
import { rankModules } from "./priorities";
import type { ModulePriority, QuickRevisionItem, StudyPlan, StudyPlanState, StudyPlanSummary, StudyPlanTask, StudyPlannerSource, StudyPriority, StudyTaskType } from "./types";

/**
 * Deterministic task generation (Phase 12C).
 *
 * For each ranked module (see priorities.ts), in rank order:
 *   P1 weak module        → PRACTICE_QUIZ, then REVIEW_IMPORTANT_QUESTIONS (if any exist for
 *                           the module or its subject), then STUDY_MATERIAL (if the subject
 *                           has resources)
 *   P2 not attempted      → PRACTICE_QUIZ; + STUDY_MATERIAL when resources exist
 *   P2 insufficient data  → PRACTICE_QUIZ
 *   P2 weak subject       → REVIEW_IMPORTANT_QUESTIONS if any, else PRACTICE_QUIZ
 *   P3 average / stale    → REVIEW_MODULE (revision) — quiz only when important questions
 *                           are absent
 *   P4 strong recent      → no per-module task (maintenance is covered by Quick Revision)
 * Then, once: REVIEW_SAVED_ANSWERS (P3, or P4 when everything is strong) if savedAnswers > 0.
 * De-dup by task id, max MAX_TASKS_PER_SUBJECT per subject, max MAX_PLAN_TASKS total.
 * No activity at all (0 attempts, 0 answers, 0 saved) → zero tasks (baseline empty state).
 * Output order = generation order, which is already priority-sorted (saved-answers task
 * is inserted by its own priority, after tasks of the same priority).
 */
export function generateStudyPlan(source: StudyPlannerSource, now: Date): StudyPlan {
  const { analytics } = source;
  const ranked = rankModules(analytics.subjects, source.importantQuestions, source.resources, now);
  const iqBySubject = new Set(source.importantQuestions.map((q) => q.subjectId));

  const tasks: StudyPlanTask[] = [];
  const seen = new Set<string>();
  const perSubject = new Map<string, number>();
  const push = (t: StudyPlanTask) => {
    if (seen.has(t.id)) return;
    const n = t.subjectId ? (perSubject.get(t.subjectId) ?? 0) : 0;
    if (t.subjectId && n >= MAX_TASKS_PER_SUBJECT) return;
    seen.add(t.id);
    if (t.subjectId) perSubject.set(t.subjectId, n + 1);
    tasks.push(t);
  };

  for (const m of ranked) {
    const hasIq = m.importantQuestions > 0 || iqBySubject.has(m.subjectId);
    const hasRes = m.subjectResources > 0;
    switch (m.reason) {
      case "weak_performance":
        push(task("PRACTICE_QUIZ", m, `Your quiz accuracy here is ${m.accuracy}% over ${m.questionsAttempted} questions — below your average threshold.`));
        if (hasIq) push(task("REVIEW_IMPORTANT_QUESTIONS", m, `Work through the important questions for this module before your next quiz.`));
        if (hasRes) push(task("STUDY_MATERIAL", m, `Study the published resources for ${m.subjectName} to close the gap.`));
        break;
      case "not_attempted":
        push(task("PRACTICE_QUIZ", m, "You haven't taken a quiz on this module yet. A short quiz sets your baseline."));
        if (hasRes) push(task("STUDY_MATERIAL", m, `Published resources are available for ${m.subjectName}.`));
        break;
      case "insufficient_data":
        push(task("PRACTICE_QUIZ", m, `Only ${m.questionsAttempted} question${m.questionsAttempted === 1 ? "" : "s"} attempted so far — not enough to judge. Take another quiz.`));
        break;
      case "weak_subject":
        if (hasIq) push(task("REVIEW_IMPORTANT_QUESTIONS", m, `${m.subjectName} needs attention overall; this module is holding up, so review to keep it that way.`));
        else push(task("PRACTICE_QUIZ", m, `${m.subjectName} needs attention overall. Reinforce this module with a quiz.`));
        break;
      case "average_performance":
        push(task("REVIEW_MODULE", m, `Accuracy is ${m.accuracy}% — solid, but there is room to move it into the strong range.`));
        if (!hasIq) push(task("PRACTICE_QUIZ", m, "Another quiz will show whether the revision helped."));
        break;
      case "stale":
        push(task("REVIEW_MODULE", m, "You were strong here, but it has been a while. A quick revision keeps it fresh."));
        break;
      case "strong_recent":
        break;
    }
  }

  const allStrong = analytics.subjects.length > 0 && analytics.subjects.every((s) => s.status === "strong");
  if (analytics.overview.savedAnswers > 0) {
    const t: StudyPlanTask = {
      id: "REVIEW_SAVED_ANSWERS:-:-",
      type: "REVIEW_SAVED_ANSWERS",
      priority: allStrong ? "P4" : "P3",
      title: "Revise your saved answers",
      reason: `You have ${analytics.overview.savedAnswers} saved answer${analytics.overview.savedAnswers === 1 ? "" : "s"}. Re-reading them is a fast revision session.`,
      subjectId: null,
      subjectName: null,
      moduleId: null,
      moduleName: null,
      moduleNumber: null,
      effort: "quick",
      action: "review_answers",
    };
    const idx = tasks.findIndex((x) => PRIORITY_RANK[x.priority] > PRIORITY_RANK[t.priority]);
    if (idx === -1) tasks.push(t);
    else tasks.splice(idx, 0, t);
  }

  // A student with no activity at all gets the baseline empty state, not a
  // wall of "not attempted" tasks — the plan starts after the first activity.
  const noActivity = analytics.overview.totalQuizAttempts === 0 && analytics.overview.answersGenerated === 0 && analytics.overview.savedAnswers === 0;
  const finalTasks = noActivity ? [] : tasks.slice(0, MAX_PLAN_TASKS);
  const state = deriveState(analytics, finalTasks.length);
  return {
    summary: summarize(state, finalTasks, ranked),
    startHere: finalTasks[0] ?? null,
    tasks: finalTasks,
    quickRevision: quickRevision(source),
    generatedAt: now.toISOString(),
  };
}

const PRIORITY_RANK: Record<StudyPriority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

const TITLE: Record<Exclude<StudyTaskType, "REVIEW_SAVED_ANSWERS">, (m: ModulePriority) => string> = {
  PRACTICE_QUIZ: (m) => `Practice quiz — ${moduleLabel(m)}`,
  REVIEW_IMPORTANT_QUESTIONS: (m) => `Review important questions — ${moduleLabel(m)}`,
  STUDY_MATERIAL: (m) => `Study resources — ${m.subjectName}`,
  REVIEW_MODULE: (m) => `Revise ${moduleLabel(m)}`,
};
const EFFORT: Record<StudyTaskType, StudyPlanTask["effort"]> = {
  PRACTICE_QUIZ: "medium",
  REVIEW_IMPORTANT_QUESTIONS: "medium",
  STUDY_MATERIAL: "deep",
  REVIEW_MODULE: "quick",
  REVIEW_SAVED_ANSWERS: "quick",
};
const ACTION: Record<StudyTaskType, StudyPlanTask["action"]> = {
  PRACTICE_QUIZ: "practice_quiz",
  REVIEW_IMPORTANT_QUESTIONS: "view_important_questions",
  STUDY_MATERIAL: "explore_subject",
  REVIEW_MODULE: "view_important_questions",
  REVIEW_SAVED_ANSWERS: "review_answers",
};

function moduleLabel(m: ModulePriority): string {
  return m.moduleNumber !== null ? `Module ${m.moduleNumber} (${m.subjectName})` : `${m.moduleName} (${m.subjectName})`;
}

function task(type: Exclude<StudyTaskType, "REVIEW_SAVED_ANSWERS">, m: ModulePriority, reason: string): StudyPlanTask {
  // STUDY_MATERIAL is subject-level: one per subject regardless of module.
  const moduleScoped = type !== "STUDY_MATERIAL";
  return {
    id: `${type}:${m.subjectId}:${moduleScoped ? m.moduleId : "-"}`,
    type,
    priority: m.priority,
    title: TITLE[type](m),
    reason,
    subjectId: m.subjectId,
    subjectName: m.subjectName,
    moduleId: moduleScoped ? m.moduleId : null,
    moduleName: moduleScoped ? m.moduleName : null,
    moduleNumber: moduleScoped ? m.moduleNumber : null,
    effort: EFFORT[type],
    action: ACTION[type],
  };
}

function deriveState(a: StudentPerformanceAnalytics, taskCount: number): StudyPlanState {
  const o = a.overview;
  if (o.totalQuizAttempts === 0 && o.answersGenerated === 0 && o.savedAnswers === 0) return "no_activity";
  if (taskCount === 0) return "no_tasks";
  if (a.subjects.length > 0 && a.subjects.every((s) => s.status === "strong")) return "strong";
  const anyClassified = a.subjects.some((s) => s.status !== "insufficient_data");
  const anyUnattempted = a.subjects.some((s) => s.modules.some((m) => m.attempts === 0));
  return anyClassified && anyUnattempted ? "partial" : "active";
}

function summarize(state: StudyPlanState, tasks: readonly StudyPlanTask[], ranked: readonly ModulePriority[]): StudyPlanSummary {
  const byPriority: Record<StudyPriority, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
  for (const t of tasks) byPriority[t.priority]++;
  return {
    state,
    totalTasks: tasks.length,
    byPriority,
    modulesNotAttempted: ranked.filter((m) => m.reason === "not_attempted").length,
    modulesNeedingImprovement: ranked.filter((m) => m.reason === "weak_performance").length,
  };
}

/** Easy-to-start entries; only shown when the underlying thing exists (quiz is always available). */
function quickRevision(source: StudyPlannerSource): QuickRevisionItem[] {
  const items: QuickRevisionItem[] = [];
  const saved = source.analytics.overview.savedAnswers;
  if (saved > 0) items.push({ id: "saved_answers", title: "Saved answers", detail: `${saved} answer${saved === 1 ? "" : "s"} you bookmarked`, count: saved, action: "review_answers" });
  const iq = source.importantQuestions.length;
  if (iq > 0) items.push({ id: "important_questions", title: "Important questions", detail: `${iq} published question${iq === 1 ? "" : "s"} for your semester`, count: iq, action: "view_important_questions" });
  const res = source.resources.length;
  if (res > 0) items.push({ id: "resources", title: "Study resources", detail: `${res} resource${res === 1 ? "" : "s"} in Student Corner`, count: res, action: "explore_subject" });
  items.push({ id: "quiz", title: "Take a quiz", detail: "Any subject, any module — pick one and start.", count: null, action: "practice_quiz" });
  return items;
}
