import type {
  ModulePerformance,
  ModuleTrend,
  PerformanceStatus,
  SubjectPerformance,
  SubjectTrend,
  TrendDirection,
} from "@/features/performance/types";
import type {
  StudyPlanTask,
  StudyPriority,
} from "@/features/study-planner/types";
import type { StudentSafeDocument } from "@/types/document";

/**
 * Exam-prep workspace DTOs (Phase 14). Pure orchestration over existing
 * DTOs: nothing here is computed from raw rows except grouping/counting of
 * already-authorised lists. No user ids, storage keys or internal metadata.
 */

export interface ExamPrepModuleOption {
  readonly id: string;
  readonly name: string;
  readonly number: number;
}

export interface ExamPrepSubjectOption {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
  readonly modules: readonly ExamPrepModuleOption[];
}

/** Validated selection — ids are guaranteed to belong to the student's scope. */
export interface ExamPrepSelection {
  readonly subject: ExamPrepSubjectOption | null;
  readonly module: ExamPrepModuleOption | null;
}

export interface ExamPrepOverview {
  readonly subjectName: string;
  readonly subjectCode: string | null;
  readonly moduleLabel: string;
  readonly summary: string;
  readonly accuracy: number | null;
  readonly questionsAttempted: number;
  readonly status: PerformanceStatus | null;
  readonly trend: TrendDirection | null;
  readonly priority: StudyPriority | null;
}

export interface ExamPrepResources {
  /** Resources attached exactly to the selection (module, or subject incl. its modules). */
  readonly scoped: readonly StudentSafeDocument[];
  /** Only when a module is selected: the subject's other resources. */
  readonly subjectWide: readonly StudentSafeDocument[];
  /** Semester-wide resources (`subject_id === null`, e.g. the syllabus). */
  readonly general: readonly StudentSafeDocument[];
  readonly pyqCount: number;
  readonly available: boolean;
  /** True when the bulk read hit its cap — counts are lower bounds and are not shown. */
  readonly truncated: boolean;
}

export interface ExamPrepImportantQuestions {
  readonly available: boolean;
  /** Published questions in the selection; null when unknown (failed or capped read). */
  readonly count: number | null;
  readonly href: string;
  /** Whether the destination honours the selected module (it does not today). */
  readonly filteredByModule: false;
}

export interface ExamPrepPerformance {
  readonly available: boolean;
  readonly subject: SubjectPerformance | null;
  readonly module: ModulePerformance | null;
  readonly subjectTrend: SubjectTrend | null;
  readonly moduleTrend: ModuleTrend | null;
  readonly priority: StudyPriority | null;
  readonly hasActivity: boolean;
}

export type NextStepSource =
  | "planner"
  | "module_weakness"
  | "important_questions"
  | "study_material"
  | "quiz"
  | "explore";

export interface ExamPrepNextStep {
  readonly source: NextStepSource;
  readonly title: string;
  readonly reason: string;
  readonly href: string;
  readonly cta: string;
  readonly priority: StudyPriority | null;
  readonly task: StudyPlanTask | null;
}

export type QuickActionId =
  | "student_corner"
  | "important_questions"
  | "quiz"
  | "answers"
  | "saved_answers"
  | "performance"
  | "study_plan";

export interface ExamPrepQuickAction {
  readonly id: QuickActionId;
  readonly label: string;
  readonly description: string;
  readonly href: string;
}

export interface ExamPrepSavedAnswers {
  /** null when the count is unavailable (analytics failed). */
  readonly count: number | null;
  readonly href: string;
}

export interface ExamPrepWorkspace {
  readonly subjects: readonly ExamPrepSubjectOption[];
  readonly selection: ExamPrepSelection;
  readonly overview: ExamPrepOverview | null;
  readonly resources: ExamPrepResources;
  readonly importantQuestions: ExamPrepImportantQuestions;
  readonly performance: ExamPrepPerformance;
  readonly savedAnswers: ExamPrepSavedAnswers;
  readonly nextStep: ExamPrepNextStep;
  readonly quickActions: readonly ExamPrepQuickAction[];
  /** Which supporting sources failed (rendered as inline notices, never as errors). */
  readonly degraded: readonly (
    "resources" | "importantQuestions" | "performance"
  )[];
}
