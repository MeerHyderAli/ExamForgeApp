import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { ProgressView } from "@/components/study-progress/progress-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getMyStudyProgress } from "@/features/study-progress/core";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Progress" };
export const dynamic = "force-dynamic";

/**
 * /progress — persistent study progress & revision history (Phase 16).
 * Server page → requireOnboardedUser() → core (quiz_attempts + study_progress
 * + subject tree, all RLS/profile-scoped) → DTO → sections.
 * `?range=all` widens the default 30-day window (bounded to 100 items).
 */
export default async function ProgressPage({ searchParams }: PageProps<"/progress">) {
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const db = await createClient();
  const range = (Array.isArray(params.range) ? params.range[0] : params.range) === "all" ? "all" : "recent";
  const result = await getMyStudyProgress({ db, user: { id: user.id }, profile }, range);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your progress</h1>
        <p className="text-muted-foreground">What you&apos;ve completed and where to pick up. Completing a task records the activity — your performance still comes from quiz and exam results.</p>
      </header>
      {result.ok ? (
        <ProgressView overview={result.overview} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Your progress is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
