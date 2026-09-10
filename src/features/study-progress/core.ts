import type { PerformanceContext } from "@/features/performance/core";
import { calculateAccuracy } from "@/features/performance/metrics";
import { listResumableExams } from "@/features/quiz/exam";
import { getMyStudyPlan } from "@/features/study-planner/core";
import { TASK_CTA_LABEL, taskHref } from "@/features/study-planner/links";
import type { StudyPlan, StudyPlanTask } from "@/features/study-planner/types";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { listQuizAttempts } from "@/lib/data/quizzes";
import { listStudyProgress, listTodayCompletedTaskKeys, recordStudyTaskCompletion, removeTodayCompletion } from "@/lib/data/study-progress";
import type { DbClient } from "@/lib/data/types";
import { type AcademicContext, EMPTY_ACADEMIC_CONTEXT, examPrepHref } from "@/lib/navigation/academic-context";
import type { QuizAttempt } from "@/types";

import { HISTORY_ITEM_LIMIT, RECENT_WINDOW_DAYS } from "./constants";
import { attemptKind, buildHistoryItems, groupByDay, type QuizFact, type SubjectLookup } from "./history";
import type { ContinueStudying, HistoryItem, HistoryWindow, ProgressTotals, StudyProgressOverview, SubjectProgress } from "./types";

/**
 * Study progress core (Phase 16).
 *
 * Persisted: explicit Study Plan task completions (`study_progress`).
 * Assembled at read time: completed quiz/exam attempts (`quiz_attempts`,
 * authoritative scores) + task completions + the student's subject tree.
 * Performance analytics never read `study_progress`.
 */
export type StudyProgressContext = PerformanceContext;

export const STUDY_PROGRESS_MESSAGES = {
  unavailable: "We couldn't load your progress right now. Please try again.",
  saveFailed: "Couldn't save that. Check your connection and try again.",
  invalidTask: "That task isn't in your current study plan.",
} as const;

// ------------------------------------------------------------ task completion

export type CompleteTaskResult = { ok: true; taskId: string; done: boolean; alreadyDone: boolean } | { ok: false; code: "validation" | "not_in_plan" | "unavailable"; message: string };

/**
 * Marks a planner task done for today. The task id is validated against the
 * plan generated RIGHT NOW for this user (deterministic from their own,
 * RLS-scoped data), so a forged/foreign/cross-semester id is simply "not in
 * plan" — the client never chooses subject/module ids. Idempotent per day.
 */
export async function completeStudyTaskForUser(ctx: StudyProgressContext, rawTaskId: unknown): Promise<CompleteTaskResult> {
  const task = await resolvePlanTask(ctx, rawTaskId);
  if (!task.ok) return task;
  try {
    const r = await recordStudyTaskCompletion(ctx.db, { userId: ctx.user.id, taskType: task.task.type, taskKey: task.task.id, subjectId: task.task.subjectId, moduleId: task.task.moduleId });
    return { ok: true, taskId: task.task.id, done: true, alreadyDone: !r.created };
  } catch {
    return { ok: false, code: "unavailable", message: STUDY_PROGRESS_MESSAGES.saveFailed };
  }
}

/** Undo today's completion (history from earlier days is untouched). */
export async function uncompleteStudyTaskForUser(ctx: StudyProgressContext, rawTaskId: unknown): Promise<CompleteTaskResult> {
  const task = await resolvePlanTask(ctx, rawTaskId);
  if (!task.ok) return task;
  try {
    await removeTodayCompletion(ctx.db, ctx.user.id, task.task.id);
    return { ok: true, taskId: task.task.id, done: false, alreadyDone: false };
  } catch {
    return { ok: false, code: "unavailable", message: STUDY_PROGRESS_MESSAGES.saveFailed };
  }
}

const TASK_ID = /^[A-Z_]+:([0-9a-f-]{36}|-):([0-9a-f-]{36}|-)$/;

async function resolvePlanTask(ctx: StudyProgressContext, rawTaskId: unknown): Promise<{ ok: true; task: StudyPlanTask } | Extract<CompleteTaskResult, { ok: false }>> {
  if (typeof rawTaskId !== "string" || !TASK_ID.test(rawTaskId)) return { ok: false, code: "validation", message: STUDY_PROGRESS_MESSAGES.invalidTask };
  const plan = await getMyStudyPlan(ctx);
  if (!plan.ok) return { ok: false, code: "unavailable", message: STUDY_PROGRESS_MESSAGES.saveFailed };
  const task = plan.plan.tasks.find((t) => t.id === rawTaskId);
  if (!task) return { ok: false, code: "not_in_plan", message: STUDY_PROGRESS_MESSAGES.invalidTask };
  return { ok: true, task };
}

// ------------------------------------------------------------ planner overlay

export interface StudyPlanWithProgress {
  readonly plan: StudyPlan;
  readonly degraded: boolean;
  /** Task ids completed today (persisted). */
  readonly completedTaskIds: readonly string[];
  /** First task not completed today, or null when all are done. */
  readonly startHere: StudyPlanTask | null;
  /** Deterministic fallback when every task is done (existing quick-revision item). */
  readonly allDoneFallback: { title: string; href: string; cta: string } | null;
}

export type StudyPlanWithProgressResult = { ok: true; value: StudyPlanWithProgress } | { ok: false; message: string };

/**
 * Phase 17: which of the (already generated, global) plan's tasks belong to a
 * validated subject/module scope. No task is invented: a module scope keeps
 * that module's tasks plus the subject-level tasks of its subject; a subject
 * scope keeps every task of that subject. Semester-wide tasks (no subject,
 * e.g. "revise saved answers") are global only.
 */
export function scopePlanTasks(tasks: readonly StudyPlanTask[], scope: AcademicContext): StudyPlanTask[] {
  if (!scope.subjectId) return [...tasks];
  return tasks.filter((t) => t.subjectId === scope.subjectId && (!scope.moduleId || t.moduleId === null || t.moduleId === scope.moduleId));
}

/**
 * generateStudyPlan() → load today's completions → overlay. The planner
 * itself is untouched. With a `scope` (Phase 17) the returned plan's `tasks`
 * are filtered to the scope; task ids, completion records and the
 * `completeStudyTask` validation (against the GLOBAL plan) are the same.
 */
export async function getMyStudyPlanWithProgress(ctx: StudyProgressContext, scope: AcademicContext = EMPTY_ACADEMIC_CONTEXT): Promise<StudyPlanWithProgressResult> {
  const [plan, completed] = await Promise.all([getMyStudyPlan(ctx), listTodayCompletedTaskKeys(ctx.db, ctx.user.id).catch(() => null)]);
  if (!plan.ok) return { ok: false, message: plan.message };
  const doneSet = new Set(completed ?? []);
  const tasks = scopePlanTasks(plan.plan.tasks, scope);
  const startHere = tasks.find((t) => !doneSet.has(t.id)) ?? null;
  const fallbackItem = plan.plan.quickRevision[0] ?? null;
  return {
    ok: true,
    value: {
      plan: { ...plan.plan, tasks, startHere: tasks[0] ?? null },
      degraded: plan.degraded || completed === null,
      completedTaskIds: tasks.filter((t) => doneSet.has(t.id)).map((t) => t.id),
      startHere,
      allDoneFallback:
        tasks.length > 0 && !startHere && fallbackItem
          ? { title: fallbackItem.title, href: taskHref(fallbackItem.action, scope.subjectId, scope.moduleId), cta: TASK_CTA_LABEL[fallbackItem.action] }
          : null,
    },
  };
}

// ------------------------------------------------------------ overview

export type StudyProgressResult = { ok: true; overview: StudyProgressOverview } | { ok: false; message: string };

export async function getMyStudyProgress(ctx: StudyProgressContext, window: HistoryWindow = "recent"): Promise<StudyProgressResult> {
  const now = ctx.now ?? new Date();
  if (!ctx.profile.semester_id) return { ok: false, message: STUDY_PROGRESS_MESSAGES.unavailable };
  const since = window === "recent" ? new Date(now.getTime() - RECENT_WINDOW_DAYS * 86_400_000).toISOString() : undefined;
  try {
    const [subjects, attempts, tasks, planned, resumable] = await Promise.all([
      listSubjectsWithModules(ctx.db, { semesterId: ctx.profile.semester_id }),
      listQuizAttempts(ctx.db, { userId: ctx.user.id, limit: HISTORY_ITEM_LIMIT }),
      listStudyProgress(ctx.db, { userId: ctx.user.id, limit: HISTORY_ITEM_LIMIT }), // window applied in memory so totals stay all-time
      getMyStudyPlanWithProgress(ctx).catch(() => null),
      listResumableExams(ctx, now),
    ]);
    const quizzes = await loadQuizFacts(ctx.db, attempts);
    const lookups: SubjectLookup[] = subjects.map((s) => ({ id: s.id, name: s.name, code: s.code, modules: s.modules.map((m) => ({ id: m.id, name: m.name, number: m.number })) }));
    const all = buildHistoryItems({ attempts, quizzes, tasks, subjects: lookups });
    const windowed = since ? all.filter((i) => i.at >= since) : all;
    const items = windowed.slice(0, HISTORY_ITEM_LIMIT);
    const recentSince = new Date(now.getTime() - RECENT_WINDOW_DAYS * 86_400_000).toISOString();
    return {
      ok: true,
      overview: {
        window,
        totals: totals(all, recentSince),
        continueStudying: continueStudying({ resumable, planned: planned && planned.ok ? planned.value : null, items: all }),
        days: groupByDay(items, now),
        truncated: windowed.length > items.length || attempts.length >= HISTORY_ITEM_LIMIT || tasks.length >= HISTORY_ITEM_LIMIT,
        subjects: subjectProgress(lookups, attempts, quizzes, tasks),
        degraded: planned === null || !planned.ok,
        generatedAt: now.toISOString(),
      },
    };
  } catch {
    return { ok: false, message: STUDY_PROGRESS_MESSAGES.unavailable };
  }
}

/** One bulk read of the quizzes referenced by the attempts (no N+1). */
async function loadQuizFacts(db: DbClient, attempts: readonly QuizAttempt[]): Promise<QuizFact[]> {
  const ids = [...new Set(attempts.map((a) => a.quiz_id))];
  if (ids.length === 0) return [];
  const { data, error } = await db.from("quizzes").select("id, subject_id, module_id").in("id", ids);
  if (error) throw error;
  return data;
}

function totals(items: readonly HistoryItem[], recentSince: string): ProgressTotals {
  const recentModules = new Set(items.filter((i) => i.at >= recentSince && i.moduleId).map((i) => i.moduleId));
  return {
    tasksCompleted: items.filter((i) => i.kind === "study_task_completed").length,
    quizzesCompleted: items.filter((i) => i.kind === "quiz_completed").length,
    examsCompleted: items.filter((i) => i.kind === "exam_completed").length,
    modulesWithRecentActivity: recentModules.size,
  };
}

/**
 * Deterministic "continue": (1) an unexpired in-progress exam is a real
 * resume state; (2) the planner's persisted Start Here; (3) the all-done
 * fallback; (4) nothing (empty state handles it).
 */
function continueStudying(p: { resumable: { attemptId: string; totalQuestions: number }[]; planned: StudyPlanWithProgress | null; items: readonly HistoryItem[] }): ContinueStudying | null {
  const exam = p.resumable[0];
  if (exam) return { source: "in_progress_exam", title: "Resume your exam", reason: `${exam.totalQuestions} questions, timer still running.`, href: `/quiz/exam/${exam.attemptId}`, cta: "Resume exam" };
  if (p.planned?.startHere) {
    const t = p.planned.startHere;
    return { source: "start_here", title: t.title, reason: t.reason, href: taskHref(t.action, t.subjectId, t.moduleId), cta: TASK_CTA_LABEL[t.action] };
  }
  if (p.planned?.allDoneFallback) return { source: "quick_revision", title: p.planned.allDoneFallback.title, reason: "Every task in today's plan is done — keep the momentum with a quick revision.", href: p.planned.allDoneFallback.href, cta: p.planned.allDoneFallback.cta };
  const last = p.items.find((i) => i.subjectId);
  if (last?.subjectId) return { source: "recent_subject", title: `Continue ${last.subjectName ?? "your last subject"}`, reason: "Pick up where your most recent activity left off.", href: examPrepHref(last.subjectId, last.moduleId), cta: "Open exam prep" };
  return null;
}

function subjectProgress(subjects: readonly SubjectLookup[], attempts: readonly QuizAttempt[], quizzes: readonly QuizFact[], tasks: readonly { subject_id: string | null; module_id: string | null; completed_at: string }[]): SubjectProgress[] {
  const quizById = new Map(quizzes.map((q) => [q.id, q]));
  return subjects.map((s) => {
    const modules = new Set<string>();
    let last: string | null = null;
    let lastAccuracy: number | null = null;
    let quizzesCompleted = 0;
    // attempts are newest-first
    for (const a of attempts) {
      const q = quizById.get(a.quiz_id);
      if (!q || q.subject_id !== s.id || !a.completed_at) continue;
      quizzesCompleted++;
      modules.add(q.module_id);
      if (lastAccuracy === null) lastAccuracy = calculateAccuracy(a.score, a.total_questions);
      if (!last || a.completed_at > last) last = a.completed_at;
    }
    let tasksCompleted = 0;
    for (const t of tasks) {
      if (t.subject_id !== s.id) continue;
      tasksCompleted++;
      if (t.module_id) modules.add(t.module_id);
      if (!last || t.completed_at > last) last = t.completed_at;
    }
    return { subjectId: s.id, subjectName: s.name, subjectCode: s.code, moduleCount: s.modules.length, modulesWithActivity: modules.size, tasksCompleted, quizzesCompleted, lastActivityAt: last, lastAccuracy };
  });
}

export { attemptKind };

// ------------------------------------------------------------ exam prep summary

export interface RecentProgressSummary {
  readonly items: readonly HistoryItem[];
  readonly continueStudying: ContinueStudying | null;
}

/**
 * Concise summary for /exam-prep: the newest few activities (optionally
 * filtered to a subject) plus the same "continue" pointer as /progress.
 * Failures degrade to null — the workspace renders without the card.
 */
export async function getRecentProgressSummary(ctx: StudyProgressContext, params: { subjectId?: string | null; limit: number }): Promise<RecentProgressSummary | null> {
  const r = await getMyStudyProgress(ctx, "recent");
  if (!r.ok) return null;
  const all = r.overview.days.flatMap((d) => d.items);
  const items = (params.subjectId ? all.filter((i) => i.subjectId === params.subjectId) : all).slice(0, params.limit);
  return { items, continueStudying: r.overview.continueStudying };
}
