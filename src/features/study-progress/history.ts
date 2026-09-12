import type { StudyTaskType } from "@/features/study-planner/types";
import { answersHref, examPrepHref, importantQuestionsHref, quizHref, studentCornerHref } from "@/lib/navigation/academic-context";
import type { QuizAttempt } from "@/types";

import type { HistoryDay, HistoryItem } from "./types";

/**
 * Pure history assembly (Phase 16). Inputs are already-authorised rows; the
 * output never carries user ids or answer keys.
 */
export interface QuizFact {
  readonly id: string;
  readonly subject_id: string;
  readonly module_id: string;
}
export interface SubjectLookup {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
  readonly modules: readonly { id: string; name: string; number: number | null }[];
}
export interface TaskCompletionFact {
  readonly id: string;
  readonly task_type: string | null;
  readonly task_key: string;
  readonly subject_id: string | null;
  readonly module_id: string | null;
  readonly completed_at: string;
}

const TASK_TITLE: Record<StudyTaskType, string> = {
  PRACTICE_QUIZ: "Completed study task: practice quiz",
  REVIEW_IMPORTANT_QUESTIONS: "Completed study task: important questions",
  REVIEW_SAVED_ANSWERS: "Completed study task: saved answers review",
  STUDY_MATERIAL: "Completed study task: study material",
  REVIEW_MODULE: "Completed study task: module revision",
};
/**
 * Phase 17: a task's route carries the subject/module the completion row
 * itself recorded (only when the row still resolves in the student's current
 * tree — otherwise the base route; nothing is guessed).
 */
const TASK_HREF: Record<StudyTaskType, (s: string | null, m: string | null) => string> = {
  PRACTICE_QUIZ: (s, m) => quizHref(s, m),
  REVIEW_IMPORTANT_QUESTIONS: (s, m) => importantQuestionsHref(s, m),
  REVIEW_SAVED_ANSWERS: (s, m) => answersHref(s, m, { saved: true }),
  STUDY_MATERIAL: (s, m) => studentCornerHref(s, m),
  REVIEW_MODULE: (s, m) => studentCornerHref(s, m),
};
const TASK_TYPES = new Set<string>(Object.keys(TASK_TITLE));

export function isStudyTaskType(v: string | null): v is StudyTaskType {
  return v !== null && TASK_TYPES.has(v);
}

/**
 * An attempt is an "exam" when it was completed through the exam flow. The
 * schema has no mode column (Phase 15 decision); the only observable
 * difference is that exam attempts are created before completion, whereas a
 * practice attempt is created and completed in one call. We use that: a
 * completion ≥ 2 s after creation is an exam. Documented heuristic.
 */
export function attemptKind(a: Pick<QuizAttempt, "created_at" | "completed_at">): "quiz_completed" | "exam_completed" {
  if (!a.completed_at) return "quiz_completed";
  return new Date(a.completed_at).getTime() - new Date(a.created_at).getTime() >= 2000 ? "exam_completed" : "quiz_completed";
}

export function buildHistoryItems(params: { attempts: readonly QuizAttempt[]; quizzes: readonly QuizFact[]; tasks: readonly TaskCompletionFact[]; subjects: readonly SubjectLookup[] }): HistoryItem[] {
  const quizById = new Map(params.quizzes.map((q) => [q.id, q]));
  const subjectById = new Map(params.subjects.map((s) => [s.id, s]));
  const moduleById = new Map(params.subjects.flatMap((s) => s.modules.map((m) => [m.id, { ...m, subjectId: s.id }] as const)));
  const scope = (subjectId: string | null, moduleId: string | null) => {
    const s = subjectId ? subjectById.get(subjectId) : undefined;
    const m = moduleId && s ? moduleById.get(moduleId) : undefined;
    const okModule = m && m.subjectId === s?.id ? m : undefined;
    return { subjectId, subjectName: s?.name ?? null, moduleId, moduleNumber: okModule?.number ?? null, moduleName: okModule?.name ?? null, contextSubjectId: s ? s.id : null, contextModuleId: okModule ? okModule.id : null };
  };
  const label = (sc: ReturnType<typeof scope>) => [sc.subjectName, sc.moduleNumber !== null ? `Module ${sc.moduleNumber}` : null].filter(Boolean).join(" · ") || null;

  const pick = (sc: ReturnType<typeof scope>) => ({ subjectId: sc.subjectId, subjectName: sc.subjectName, moduleId: sc.moduleId, moduleNumber: sc.moduleNumber, moduleName: sc.moduleName });

  const items: HistoryItem[] = [];
  for (const a of params.attempts) {
    if (!a.completed_at) continue; // in-progress exams are not history
    const q = quizById.get(a.quiz_id);
    if (!q) continue; // quiz deleted: no orphan history
    const kind = attemptKind(a);
    const sc = scope(q.subject_id, q.module_id);
    items.push({
      id: `attempt:${a.id}`,
      kind,
      at: a.completed_at,
      title: kind === "exam_completed" ? "Completed exam" : "Completed quiz",
      detail: label(sc),
      ...pick(sc),
      score: { score: a.score, total: a.total_questions },
      contextHref: sc.contextSubjectId ? examPrepHref(sc.contextSubjectId, sc.contextModuleId) : null,
      taskType: null,
      href: `/quiz/result/${a.id}`, // the result route renders any completed own attempt
    });
  }
  for (const t of params.tasks) {
    const type = isStudyTaskType(t.task_type) ? t.task_type : null;
    const sc = scope(t.subject_id, t.module_id);
    items.push({
      id: `task:${t.id}`,
      kind: "study_task_completed",
      at: t.completed_at,
      title: type ? TASK_TITLE[type] : "Completed study task",
      detail: label(sc),
      ...pick(sc),
      score: null,
      contextHref: sc.contextSubjectId ? examPrepHref(sc.contextSubjectId, sc.contextModuleId) : null,
      taskType: type,
      href: type ? TASK_HREF[type](sc.contextSubjectId, sc.contextModuleId) : "/study-plan",
    });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

/** Fixed display calendar (IST, matching `formatDate`'s en-IN locale) so server/client agree. */
const DAY_TZ = "Asia/Kolkata";
export function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DAY_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
export function dayLabel(key: string, now: Date): string {
  const today = dayKey(now.toISOString());
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000).toISOString());
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function groupByDay(items: readonly HistoryItem[], now: Date): HistoryDay[] {
  const days: HistoryDay[] = [];
  for (const it of items) {
    const key = dayKey(it.at);
    const last = days[days.length - 1];
    if (last && last.date === key) (last.items as HistoryItem[]).push(it);
    else days.push({ date: key, label: dayLabel(key, now), items: [it] });
  }
  return days;
}
