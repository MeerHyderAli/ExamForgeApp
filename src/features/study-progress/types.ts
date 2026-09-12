import type { StudyTaskType } from "@/features/study-planner/types";

/**
 * Phase 16 DTOs. History is ASSEMBLED from authoritative sources at read
 * time — quiz/exam results come straight from `quiz_attempts`; only explicit
 * study-task completions are stored in `study_progress`.
 */
export type ActivityKind = "quiz_completed" | "exam_completed" | "study_task_completed";

export interface HistoryItem {
  readonly id: string;
  readonly kind: ActivityKind;
  /** Authoritative timestamp (quiz_attempts.completed_at / study_progress.completed_at). */
  readonly at: string;
  readonly title: string;
  readonly detail: string | null;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
  readonly moduleId: string | null;
  readonly moduleNumber: number | null;
  readonly moduleName: string | null;
  /** Read from quiz_attempts, never stored in study_progress. */
  readonly score: { score: number; total: number } | null;
  readonly taskType: StudyTaskType | null;
  readonly href: string;
  /** Phase 17: `/exam-prep?subject=&module=` when the item's subject (and module) resolve in the current tree; null otherwise (never guessed). */
  readonly contextHref: string | null;
}

export interface HistoryDay {
  /** YYYY-MM-DD in the app's fixed display calendar. */
  readonly date: string;
  readonly label: string;
  readonly items: readonly HistoryItem[];
}

export interface SubjectProgress {
  readonly subjectId: string;
  readonly subjectName: string;
  readonly subjectCode: string | null;
  readonly moduleCount: number;
  /** Modules with at least one completed attempt or completed task. */
  readonly modulesWithActivity: number;
  readonly tasksCompleted: number;
  readonly quizzesCompleted: number;
  readonly lastActivityAt: string | null;
  /** From the most recent completed attempt in this subject (quiz_attempts). */
  readonly lastAccuracy: number | null;
}

export interface ProgressTotals {
  readonly tasksCompleted: number;
  readonly quizzesCompleted: number;
  readonly examsCompleted: number;
  readonly modulesWithRecentActivity: number;
}

export interface ContinueStudying {
  readonly title: string;
  readonly reason: string;
  readonly href: string;
  readonly cta: string;
  readonly source: "in_progress_exam" | "start_here" | "recent_subject" | "quick_revision";
}

export type HistoryWindow = "recent" | "all";

export interface StudyProgressOverview {
  readonly window: HistoryWindow;
  readonly totals: ProgressTotals;
  readonly continueStudying: ContinueStudying | null;
  readonly days: readonly HistoryDay[];
  readonly truncated: boolean;
  readonly subjects: readonly SubjectProgress[];
  readonly degraded: boolean;
  readonly generatedAt: string;
}
