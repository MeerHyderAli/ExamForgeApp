import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { PerformanceDashboard } from "@/components/performance/performance-dashboard";
import { PerformanceHeader } from "@/components/performance/performance-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getStudentPerformanceAnalytics } from "@/features/performance/core";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Performance",
};

/**
 * /performance — the student's own quiz/study analytics (Phase 12B).
 *
 * Server page → requireOnboardedUser() → Phase 12A engine
 * (`getStudentPerformanceAnalytics`) → typed DTO → presentational sections.
 * Scope (user id, scheme/branch/semester) comes from the session profile;
 * the URL carries nothing. The page never computes metrics itself.
 */
export default async function PerformancePage() {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();

  const [academic, result] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    getStudentPerformanceAnalytics({ db, user: { id: user.id }, profile }),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <PerformanceHeader academic={academic} />
      {result.ok ? (
        <PerformanceDashboard analytics={result.analytics} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Performance data is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
