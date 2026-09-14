import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { StudyPlanHeader } from "@/components/study-planner/study-plan-header";
import { StudyPlanScope } from "@/components/study-planner/study-plan-scope";
import { StudyPlanView } from "@/components/study-planner/study-plan-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toSubjectOptions } from "@/features/exam-prep/selection";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getMyStudyPlanWithProgress } from "@/features/study-progress/core";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { getProfileWithAcademics } from "@/lib/data/profiles";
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
  const db = await createClient();

  const [academic, tree] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    profile.semester_id ? listSubjectsWithModules(db, { semesterId: profile.semester_id }).catch(() => []) : Promise.resolve([]),
  ]);
  const subjects = toSubjectOptions(tree);
  const { context } = academicContextFromParams(params, subjects);
  const result = await getMyStudyPlanWithProgress({ db, user: { id: user.id }, profile }, context);

  return (
    <div className="page-container space-y-8">
      <StudyPlanHeader academic={academic} />
      <StudyPlanScope subjects={subjects} subjectId={context.subjectId} moduleId={context.moduleId} />
      {result.ok ? (
        <>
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
