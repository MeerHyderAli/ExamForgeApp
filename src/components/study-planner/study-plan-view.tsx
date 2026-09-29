import Link from "next/link";
import { AlertCircle, Search } from "lucide-react";

import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";
import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { ReadinessLinkCard } from "@/components/readiness/readiness-link-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { StudyPlan } from "@/features/study-planner/types";
import { type AcademicContext, EMPTY_ACADEMIC_CONTEXT, examPrepHref, searchHref, studyPlanHref } from "@/lib/navigation/academic-context";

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
  scope = EMPTY_ACADEMIC_CONTEXT,
}: {
  plan: StudyPlan;
  degraded: boolean;
  /** Phase 16: task ids completed today (persisted). */
  completedTaskIds?: readonly string[];
  allDoneFallback?: { title: string; href: string; cta: string } | null;
  /** Phase 17: validated subject/module scope the plan's tasks were filtered to. */
  scope?: AcademicContext;
}) {
  const scoped = scope.subjectId !== null;
  if (plan.summary.state === "no_activity") {
    return (
      <>
        <StudyPlanEmptyState />
        <QuickRevision items={plan.quickRevision} />
        <ExamPrepLinkCard title="Prefer to work subject by subject?" description="The exam prep workspace connects questions, material, quizzes and review for one subject or module." cta="Open Exam Prep" />
        <ReadinessLinkCard cta="Check exam readiness" />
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
      {scoped ? null : <StudyPlanSummaryCard summary={plan.summary} />}
      {plan.summary.state === "no_tasks" ? (
        <StudyPlanNoTasks />
      ) : scoped && plan.tasks.length === 0 ? (
        <StudyPlanScopeEmpty scope={scope} />
      ) : (
        <StudyPlanTasks tasks={plan.tasks} initialCompleted={completedTaskIds} allDoneFallback={allDoneFallback} />
      )}
      {scoped ? <StudyPlanSearchCard scope={scope} /> : null}
      <QuickRevision items={plan.quickRevision} />
      <ExamPrepLinkCard title="Prefer to work subject by subject?" description="The exam prep workspace connects questions, material, quizzes and review for one subject or module." cta="Open Exam Prep" subjectId={scope.subjectId} moduleId={scope.moduleId} />
      <ReadinessLinkCard cta="Check exam readiness" subjectId={scope.subjectId} moduleId={scope.moduleId} />
      <AssistantLinkCard title="Questions about a task?" description="Ask the assistant to explain a task, the topic behind it, or how to approach it." cta="Ask about this plan" subjectId={scope.subjectId} moduleId={scope.moduleId} />
    </>
  );
}

function StudyPlanSearchCard({ scope }: { scope: AcademicContext }) {
  if (!scope.subjectId) return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            <Search className="size-5" aria-hidden />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">Find resources for this plan scope</h2>
            <p className="text-muted-foreground text-sm">Search academic resources using the same validated subject or module context.</p>
          </div>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href={searchHref(scope.subjectId, scope.moduleId)}>Find resources</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** Phase 17: a valid scope with no tasks in today's plan — offer the wider scope and exam prep; never invent a task. */
function StudyPlanScopeEmpty({ scope }: { scope: AcademicContext }) {
  return (
    <section aria-labelledby="scope-empty-heading" className="space-y-3" data-scope-empty="true">
      <h2 id="scope-empty-heading" className="text-section-title">Start here</h2>
      <div className="rounded-xl border border-dashed p-6">
        <p className="font-medium">No tasks for this {scope.moduleId ? "module" : "subject"} in today&apos;s plan.</p>
        <p className="text-muted-foreground mt-1 text-sm">The planner only lists what your recent activity suggests. Widen the scope, or prepare from the exam prep workspace.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={scope.moduleId ? studyPlanHref(scope.subjectId) : studyPlanHref()}>{scope.moduleId ? "Show whole subject" : "Show full plan"}</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={examPrepHref(scope.subjectId, scope.moduleId)}>Open Exam Prep</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={searchHref(scope.subjectId, scope.moduleId)}>Find resources</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
