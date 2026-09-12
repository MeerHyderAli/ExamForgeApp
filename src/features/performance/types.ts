/**
 * Analytics DTOs (Phase 12A). Intentional shapes for future consumers
 * (Phase 12B dashboard, later AI insights) — never raw database rows.
 * `accuracy: null` always means "no / not enough data", never 0 %.
 */

import type { TrendWindow } from "./constants";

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

// ------------------------------------------------------------- trends

export type TrendDirection = "improving" | "declining" | "stable" | "insufficient_data";

/** One time bucket. Only COMPLETED quiz attempts contribute; `accuracy` is null when no questions. */
export interface TrendPoint {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly quizAttempts: number;
  readonly questionsAnswered: number;
  readonly correctAnswers: number;
  readonly accuracy: number | null;
  /** Sample-size hint (Phase 18): none = 0 questions, low = below TREND_MIN_QUESTIONS, normal otherwise. */
  readonly sample: TrendSampleSize;
}

export type TrendSampleSize = "none" | "low" | "normal";

export interface TrendSummary {
  readonly currentAccuracy: number | null;
  readonly previousAccuracy: number | null;
  /** current − previous in percentage points; null unless both accuracies exist. */
  readonly accuracyDelta: number | null;
  readonly trend: TrendDirection;
  readonly currentQuestions: number;
  readonly previousQuestions: number;
  readonly currentQuizAttempts: number;
  readonly previousQuizAttempts: number;
}

export interface SubjectTrend extends TrendSummary {
  readonly subjectId: string;
  readonly subjectName: string;
}

export interface ModuleTrend extends TrendSummary {
  readonly subjectId: string;
  readonly subjectName: string;
  readonly moduleId: string;
  readonly moduleName: string;
  readonly moduleNumber: number | null;
}

/** Practice volume per period — a separate concept from performance. */
export interface ActivityPeriod {
  readonly completedQuizzes: number;
  readonly questionsAnswered: number;
  readonly generatedAnswers: number;
  readonly savedAnswers: number;
}

export interface ActivityComparison {
  readonly current: ActivityPeriod;
  readonly previous: ActivityPeriod;
}

export interface PerformanceTrend {
  readonly window: TrendWindow;
  readonly bucketDays: number;
  readonly currentStart: string;
  readonly previousStart: string;
  readonly end: string;
  readonly overall: TrendSummary;
  readonly activity: ActivityComparison;
  readonly points: readonly TrendPoint[];
  readonly subjectTrends: readonly SubjectTrend[];
  /** Every current-semester module (Phase 18), in the same trend order as subjects. */
  readonly moduleTrends: readonly ModuleTrend[];
  readonly improvingSubjects: readonly SubjectTrend[];
  readonly decliningSubjects: readonly SubjectTrend[];
  readonly improvingModules: readonly ModuleTrend[];
  readonly decliningModules: readonly ModuleTrend[];
  /** Whether the student has ANY completed quiz in scope (ever). */
  readonly hasQuizHistory: boolean;
  /** False when the source reads hit their cap — history may be incomplete. */
  readonly complete: boolean;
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
