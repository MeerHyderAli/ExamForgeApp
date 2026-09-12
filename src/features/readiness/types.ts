import type { PerformanceStatus, TrendDirection } from "@/features/performance/types";

import type { ReadinessStatus } from "./constants";

/** Module state = Phase 12A status plus an explicit "not_attempted" (0 completed quizzes). */
export type ModuleReadinessState = PerformanceStatus | "not_attempted";

export interface ModuleReadiness {
  readonly moduleId: string;
  readonly moduleName: string;
  readonly moduleNumber: number | null;
  readonly state: ModuleReadinessState;
  readonly accuracy: number | null;
  readonly questionsAnswered: number;
  readonly completedAttempts: number;
}

export type ReadinessActionKind = "practice_module" | "practice_subject" | "study_plan" | "exam_prep";

/** One deterministic next step; `href` is built with the Phase 17 helpers. */
export interface ReadinessAction {
  readonly kind: ReadinessActionKind;
  readonly label: string;
  readonly href: string;
  readonly moduleId: string | null;
}

export interface SubjectReadiness {
  readonly subjectId: string;
  readonly subjectName: string;
  readonly subjectCode: string | null;
  readonly status: ReadinessStatus;
  /** Σcorrect / Σquestions over completed attempts (all-time, current semester). */
  readonly accuracy: number | null;
  readonly completedAttempts: number;
  readonly questionsAnswered: number;
  readonly moduleCount: number;
  readonly modulesAttempted: number;
  /** attempted / total × 100, one decimal; 0 when the subject has no modules. */
  readonly moduleCoveragePercent: number;
  readonly strongModuleCount: number;
  readonly weakModuleCount: number;
  readonly unattemptedModuleCount: number;
  /** Phase 13 30-day trend for the subject (null when trend data was unavailable). */
  readonly recentAccuracy: number | null;
  readonly recentDelta: number | null;
  readonly recentTrend: TrendDirection | null;
  /** Modules with `needs_improvement`, worst accuracy first. */
  readonly criticalModules: readonly ModuleReadiness[];
  /** What to work on next: critical → unattempted → insufficient-data modules (deduplicated). */
  readonly focusModules: readonly ModuleReadiness[];
  readonly modules: readonly ModuleReadiness[];
  readonly primaryAction: ReadinessAction;
  readonly secondaryActions: readonly ReadinessAction[];
  /** Template sentence assembled from the facts above (not AI). */
  readonly explanation: string;
}

export interface ReadinessOverview {
  readonly subjectCount: number;
  readonly counts: Record<ReadinessStatus, number>;
}

export interface ReadinessSelection {
  readonly subject: SubjectReadiness | null;
  readonly module: ModuleReadiness | null;
}

export interface ExamReadiness {
  readonly overview: ReadinessOverview;
  /** Risk-first order (see READINESS_ORDER), then name. */
  readonly subjects: readonly SubjectReadiness[];
  readonly selection: ReadinessSelection;
  /** True when the student has at least one completed quiz in scope. */
  readonly hasEvidence: boolean;
  /** False when the performance source hit its row cap — claims are then hedged. */
  readonly complete: boolean;
  readonly trendWindow: 30;
  readonly computedAt: string;
}

export type ReadinessResult = { ok: true; readiness: ExamReadiness } | { ok: false; message: string };
