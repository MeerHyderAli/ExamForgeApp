import type { PerformanceStatus, StudentPerformanceAnalytics } from "@/features/performance/types";

/** P1 critical → P4 maintenance. Text labels live in `PRIORITY_LABEL`. */
export type StudyPriority = "P1" | "P2" | "P3" | "P4";

export const PRIORITY_LABEL: Record<StudyPriority, string> = { P1: "Critical", P2: "High", P3: "Normal", P4: "Maintenance" };

export type StudyTaskType = "PRACTICE_QUIZ" | "REVIEW_IMPORTANT_QUESTIONS" | "REVIEW_SAVED_ANSWERS" | "STUDY_MATERIAL" | "REVIEW_MODULE";

export type StudyEffort = "quick" | "medium" | "deep";

export type StudyTaskAction = "practice_quiz" | "view_important_questions" | "review_answers" | "explore_subject";

/** Why a module/subject got its priority — one machine-readable reason. */
export type PriorityReason = "weak_performance" | "weak_subject" | "not_attempted" | "insufficient_data" | "average_performance" | "stale" | "strong_recent";

export interface ModulePriority {
  readonly subjectId: string;
  readonly subjectName: string;
  readonly moduleId: string;
  readonly moduleName: string;
  readonly moduleNumber: number | null;
  readonly priority: StudyPriority;
  readonly reason: PriorityReason;
  readonly status: PerformanceStatus;
  readonly accuracy: number | null;
  readonly questionsAttempted: number;
  readonly lastActivityAt: string | null;
  readonly importantQuestions: number;
  readonly subjectResources: number;
}

export interface StudyPlanTask {
  /** Stable, deterministic: `${type}:${subjectId ?? "-"}:${moduleId ?? "-"}`. */
  readonly id: string;
  readonly type: StudyTaskType;
  readonly priority: StudyPriority;
  readonly title: string;
  readonly reason: string;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
  readonly moduleId: string | null;
  readonly moduleName: string | null;
  readonly moduleNumber: number | null;
  readonly effort: StudyEffort;
  readonly action: StudyTaskAction;
}

/** Overall situation the plan was generated for — drives the page's framing. */
export type StudyPlanState = "no_activity" | "partial" | "strong" | "active" | "no_tasks";

export interface StudyPlanSummary {
  readonly state: StudyPlanState;
  readonly totalTasks: number;
  readonly byPriority: Readonly<Record<StudyPriority, number>>;
  readonly modulesNotAttempted: number;
  readonly modulesNeedingImprovement: number;
}

export interface QuickRevisionItem {
  readonly id: "saved_answers" | "important_questions" | "resources" | "quiz";
  readonly title: string;
  readonly detail: string;
  readonly count: number | null;
  readonly action: StudyTaskAction;
}

export interface StudyPlan {
  readonly summary: StudyPlanSummary;
  readonly startHere: StudyPlanTask | null;
  readonly tasks: readonly StudyPlanTask[];
  readonly quickRevision: readonly QuickRevisionItem[];
  readonly generatedAt: string;
}

/** Facts the planner needs beyond the analytics DTO (counts only, no bodies). */
export interface ImportantQuestionFact {
  readonly subjectId: string;
  readonly moduleId: string | null;
}
export interface ResourceFact {
  readonly subjectId: string | null;
  readonly moduleId: string | null;
}

export interface StudyPlannerSource {
  readonly analytics: StudentPerformanceAnalytics;
  readonly importantQuestions: readonly ImportantQuestionFact[];
  readonly resources: readonly ResourceFact[];
}
