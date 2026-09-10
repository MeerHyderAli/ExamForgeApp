import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import type { StudyPlan } from "@/features/study-planner/types";

import { QuickRevision } from "./quick-revision";
import { StudyPlanEmptyState, StudyPlanNoTasks } from "./study-plan-empty-state";
import { StudyPlanSummaryCard } from "./study-plan-summary";
import { StudyPlanTasks } from "./study-plan-tasks";

/**
 * Section composition (server). States come from the planner summary:
 *  no_activity → baseline empty state + quick revision
 *  no_tasks    → fallback card + quick revision
 *  otherwise   → summary → start here → plan → quick revision
 */
export function StudyPlanView({
  plan,
  degraded,
  completedTaskIds = [],
  allDoneFallback = null,
}: {
  plan: StudyPlan;
  degraded: boolean;
  /** Phase 16: task ids completed today (persisted). */
  completedTaskIds?: readonly string[];
  allDoneFallback?: { title: string; href: string; cta: string } | null;
}) {
  if (plan.summary.state === "no_activity") {
    return (
      <>
        <StudyPlanEmptyState />
        <QuickRevision items={plan.quickRevision} />
        <ExamPrepLinkCard title="Prefer to work subject by subject?" description="The exam prep workspace connects questions, material, quizzes and review for one subject or module." cta="Open Exam Prep" />
      </>
    );
  }
  return (
    <>
      {degraded ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription>Some study resources, important questions or saved progress couldn&apos;t be loaded, so parts of this plan may be incomplete.</AlertDescription>
        </Alert>
      ) : null}
      <StudyPlanSummaryCard summary={plan.summary} />
      {plan.summary.state === "no_tasks" ? <StudyPlanNoTasks /> : <StudyPlanTasks tasks={plan.tasks} initialCompleted={completedTaskIds} allDoneFallback={allDoneFallback} />}
      <QuickRevision items={plan.quickRevision} />
      <ExamPrepLinkCard title="Prefer to work subject by subject?" description="The exam prep workspace connects questions, material, quizzes and review for one subject or module." cta="Open Exam Prep" />
    </>
  );
}
