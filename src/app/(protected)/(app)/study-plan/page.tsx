import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { StudyPlanHeader } from "@/components/study-planner/study-plan-header";
import { StudyPlanScope } from "@/components/study-planner/study-plan-scope";
import { StudyPlanView } from "@/components/study-planner/study-plan-view";
import { PyqCoverageCard } from "@/components/pyqs/pyq-coverage-card";
import { PyqQuestionInsightCard } from "@/components/pyqs/pyq-question-insight-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toSubjectOptions } from "@/features/exam-prep/selection";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadStudentPyqCoverageInsight, loadStudentPyqQuestionInsight } from "@/features/pyqs/analytics-server";
import { pyqHref } from "@/features/pyqs/core";
import { getMyStudyPlanWithProgress } from "@/features/study-progress/core";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";
import { academicContextFromParams } from "@/lib/navigation/academic-context";

export const metadata: Metadata = {
  title: "Study Plan",
};

/**
 * /study-plan — deterministic study priorities and revision workflow
 * (Phase 12C). Server page → requireOnboardedUser() → planner core (Phase
 * 12A analytics + published questions/resources, all profile-scoped) →
 * StudyPlan DTO → Phase 16 overlay of today's persisted task completions →
 * presentational sections.
 *
 * Phase 17: `?subject=&module=` narrows the SAME generated plan to one
 * subject/module. The ids are resolved against the student's own subject
 * tree (never queried directly); invalid → falls back to the wider scope.
 */
export default async function StudyPlanPage({ searchParams }: PageProps<"/study-plan">) {
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const academic = profile.academic;
  const db = await createClient();

  const tree = profile.semester_id
    ? await listSubjectsWithModules(db, { semesterId: profile.semester_id }).catch(() => [])
    : [];
  const subjects = toSubjectOptions(tree);
  const { context } = academicContextFromParams(params, subjects);
  const result = await getMyStudyPlanWithProgress({ db, user: { id: user.id }, profile }, context);
  const selectedSubject = context.subjectId ? subjects.find((subject) => subject.id === context.subjectId) ?? null : null;
  const pyqFilters = selectedSubject ? {
    branchId: profile.branch_id,
    semesterId: profile.semester_id,
    subjectId: selectedSubject.id,
  } : null;
  const [pyqInsight, pyqQuestionInsight] = pyqFilters
    ? await Promise.all([
        loadStudentPyqCoverageInsight(db, pyqFilters).catch(() => null),
        loadStudentPyqQuestionInsight(db, pyqFilters).catch(() => null),
      ])
    : [null, null];
  const subjectPyqHref = selectedSubject && pyqInsight?.totalPublishedPapers
    ? pyqHref({ branchId: profile.branch_id, semesterId: profile.semester_id, subjectId: selectedSubject.id })
    : null;

  return (
    <div className="page-container space-y-8">
      <StudyPlanHeader academic={academic} />
      <StudyPlanScope subjects={subjects} subjectId={context.subjectId} moduleId={context.moduleId} />
      {result.ok ? (
        <>
          {pyqInsight && selectedSubject ? (
            <PyqCoverageCard
              title="PYQ context for this study plan"
              description={`Factual PYQ availability for ${selectedSubject.name}. Study-plan priorities are unchanged.`}
              insight={pyqInsight}
              href={subjectPyqHref}
              cta="Open Subject PYQs"
              emptyMessage="No published PYQs are currently available for this selected subject."
            />
          ) : null}
          {selectedSubject ? (
            <PyqQuestionInsightCard
              title="Structured PYQ questions available"
              description={`Verified extracted question counts for ${selectedSubject.name}. Study-plan priorities are unchanged.`}
              insight={pyqQuestionInsight}
              href={subjectPyqHref ?? "/pyqs"}
              compact
            />
          ) : null}
          <StudyPlanView
            plan={result.value.plan}
            degraded={result.value.degraded}
            completedTaskIds={result.value.completedTaskIds}
            allDoneFallback={result.value.allDoneFallback}
            scope={context}
          />
          <AdSlot placement="STUDY_PLAN" />
        </>
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Your study plan is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
