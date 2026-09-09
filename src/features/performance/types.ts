/**
 * Analytics DTOs (Phase 12A). Intentional shapes for future consumers
 * (Phase 12B dashboard, later AI insights) — never raw database rows.
 * `accuracy: null` always means "no / not enough data", never 0 %.
 */

export type PerformanceStatus = "strong" | "average" | "needs_improvement" | "insufficient_data";

export interface PerformanceCounts {
  /** All attempts (completed or not). */
  readonly attempts: number;
  /** Attempts with `completed_at` set. Only these feed accuracy. */
  readonly completedAttempts: number;
  /** Sum of total_questions over completed attempts. */
  readonly questionsAttempted: number;
  readonly correctAnswers: number;
  /** questionsAttempted − correctAnswers (skipped questions count as not correct). */
  readonly incorrectAnswers: number;
  /** correct / attempted × 100, rounded; null when questionsAttempted = 0. */
  readonly accuracy: number | null;
}

export interface ModulePerformance extends PerformanceCounts {
  readonly moduleId: string;
  readonly moduleName: string;
  readonly moduleNumber: number | null;
  readonly subjectId: string;
  readonly subjectName: string;
  readonly answersGenerated: number;
  readonly lastActivityAt: string | null;
  readonly status: PerformanceStatus;
}

export interface SubjectPerformance extends PerformanceCounts {
  readonly subjectId: string;
  readonly subjectName: string;
  readonly subjectCode: string | null;
  readonly answersGenerated: number;
  readonly lastActivityAt: string | null;
  readonly modules: readonly ModulePerformance[];
  readonly status: PerformanceStatus;
}

export interface PerformanceOverview {
  readonly totalQuizAttempts: number;
  readonly completedQuizAttempts: number;
  readonly totalQuestionsAttempted: number;
  readonly totalCorrectAnswers: number;
  readonly totalIncorrectAnswers: number;
  readonly overallAccuracy: number | null;
  readonly answersGenerated: number;
  readonly savedAnswers: number;
  /** Subjects (in the current semester) with at least one quiz attempt. */
  readonly activeSubjects: number;
  readonly strongestSubject: SubjectPerformance | null;
  readonly weakestSubject: SubjectPerformance | null;
  readonly lastStudyActivityAt: string | null;
}

export interface StudyActivitySummary {
  readonly lastActivityAt: string | null;
  /** Answers generated + bookmarks + quiz attempts started + quizzes completed. */
  readonly activityLast7Days: number;
  readonly activityLast30Days: number;
  readonly answersGeneratedLast7Days: number;
  readonly quizzesCompletedLast7Days: number;
}

export type StudyRecommendationType = "weak_module" | "weak_subject" | "continue_practice" | "start_subject" | "review_saved_answers";
export type StudyRecommendationAction = "practice_quiz" | "view_important_questions" | "review_answers" | "explore_subject";

export interface StudyRecommendation {
  readonly id: string;
  readonly type: StudyRecommendationType;
  /** Lower = more important (1 is highest). */
  readonly priority: number;
  readonly title: string;
  readonly description: string;
  readonly subjectId: string | null;
  readonly moduleId: string | null;
  readonly action: StudyRecommendationAction;
}

export interface StudentPerformanceAnalytics {
  readonly overview: PerformanceOverview;
  readonly subjects: readonly SubjectPerformance[];
  readonly strongestSubject: SubjectPerformance | null;
  readonly weakestSubject: SubjectPerformance | null;
  readonly strongestModule: ModulePerformance | null;
  readonly weakestModule: ModulePerformance | null;
  readonly activity: StudyActivitySummary;
  readonly recommendations: readonly StudyRecommendation[];
  /** Reference time used for every window calculation (ISO). */
  readonly computedAt: string;
}
