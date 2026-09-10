import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { StudyPlanHeader } from "@/components/study-planner/study-plan-header";
import { StudyPlanView } from "@/components/study-planner/study-plan-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getMyStudyPlanWithProgress } from "@/features/study-progress/core";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Study Plan",
};

/**
 * /study-plan — deterministic study priorities and revision workflow
 * (Phase 12C). Server page → requireOnboardedUser() → planner core (Phase
 * 12A analytics + published questions/resources, all profile-scoped) →
 * StudyPlan DTO → Phase 16 overlay of today's persisted task completions →
 * presentational sections. No URL input.
 */
export default async function StudyPlanPage() {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();

  const [academic, result] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    getMyStudyPlanWithProgress({ db, user: { id: user.id }, profile }),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <StudyPlanHeader academic={academic} />
      {result.ok ? (
        <StudyPlanView plan={result.value.plan} degraded={result.value.degraded} completedTaskIds={result.value.completedTaskIds} allDoneFallback={result.value.allDoneFallback} />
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
