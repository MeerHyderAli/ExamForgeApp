import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";
import { ReadinessLinkCard } from "@/components/readiness/readiness-link-card";
import { StudyPlanLinkCard } from "@/components/study-planner/study-plan-link-card";
import type { PerformanceTrend, StudentPerformanceAnalytics } from "@/features/performance/types";

import { FocusAreas, StrongestAreas } from "./highlight-areas";
import { PerformanceEmptyState, QuizDataNotice } from "./performance-empty-state";
import { PerformanceOverview } from "./performance-overview";
import { PerformanceStats } from "./performance-stats";
import { ProgressSection } from "./progress-section";
import { StudyActivity } from "./study-activity";
import { StudyRecommendations } from "./study-recommendations";
import { SubjectPerformanceList } from "./subject-performance-list";

/**
 * Section composition for /performance (server component). Reads the Phase
 * 12A DTO only; every number shown is taken from it verbatim.
 *
 * States:
 *  - brand-new (0 attempts AND 0 answers): empty state + recommendations only
 *  - answers but no quizzes: notice + full layout with "no quiz data" values
 *  - otherwise: full layout
 */
export function PerformanceDashboard({ analytics: a, trend }: { analytics: StudentPerformanceAnalytics; trend?: PerformanceTrend }) {
  const isNew = a.overview.totalQuizAttempts === 0 && a.overview.answersGenerated === 0;
  if (isNew) {
    return (
      <>
        <PerformanceEmptyState />
        <StudyRecommendations recommendations={a.recommendations} />
      </>
    );
  }
  const noQuizzes = a.overview.totalQuizAttempts === 0;
  return (
    <>
      {noQuizzes ? <QuizDataNotice /> : <PerformanceOverview overview={a.overview} />}
      <PerformanceStats overview={a.overview} />
      <StudyPlanLinkCard />
      <ReadinessLinkCard />
      <AssistantLinkCard title="Want these numbers explained?" description="Ask the assistant what your accuracy and weak modules mean and where to start." cta="Ask about my performance" />
      <StudyRecommendations recommendations={a.recommendations} />
      {trend ? <ProgressSection trend={trend} /> : null}
      <SubjectPerformanceList subjects={a.subjects} />
      <div className="grid gap-8 lg:grid-cols-2">
        <FocusAreas subject={a.weakestSubject} module={a.weakestModule} />
        <StrongestAreas subject={a.strongestSubject} module={a.strongestModule} />
      </div>
      <StudyActivity activity={a.activity} />
      <ExamPrepLinkCard title="Prepare for your exam" description="Work subject by subject: questions, material, practice and review in one place." cta="Prepare for your exam" />
    </>
  );
}
