import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { PerformanceDashboard } from "@/components/performance/performance-dashboard";
import { PerformanceHeader } from "@/components/performance/performance-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DEFAULT_TREND_WINDOW } from "@/features/performance/constants";
import { getStudentPerformanceAnalytics } from "@/features/performance/core";
import { parseTrendWindow } from "@/features/performance/trends";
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
 * Scope (user id, scheme/branch/semester) comes from the session profile.
 * The only URL input is `?trend=7|30|90` (Phase 13/18 window; validated, falls
 * back to the default). The page never computes metrics itself.
 */
export default async function PerformancePage({ searchParams }: PageProps<"/performance">) {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const params = await searchParams;
  const trendWindow = parseTrendWindow(Array.isArray(params.trend) ? params.trend[0] : params.trend, DEFAULT_TREND_WINDOW);

  const [academic, result] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    getStudentPerformanceAnalytics({ db, user: { id: user.id }, profile }, { trendWindow }),
  ]);

  return (
    <div className="page-container space-y-8">
      <PerformanceHeader academic={academic} />
      {result.ok ? (
        <>
          <PerformanceDashboard analytics={result.analytics} trend={result.trend} />
          <AdSlot placement="PERFORMANCE" />
        </>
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
