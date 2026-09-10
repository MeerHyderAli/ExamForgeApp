import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { ReadinessHeader } from "@/components/readiness/readiness-header";
import { ReadinessView } from "@/components/readiness/readiness-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getExamReadiness } from "@/features/readiness/core";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Exam Readiness",
};

/**
 * /readiness — exam readiness (Phase 19). Server page → requireOnboardedUser()
 * → Phase 12A/13 analytics (5 bulk queries) → Phase 17 validation of
 * ?subject/?module against the same subject tree → pure readiness → view.
 * URL params are navigation context only; nothing is computed client-side.
 */
export default async function ReadinessPage({ searchParams }: PageProps<"/readiness">) {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const params = await searchParams;

  const [academic, result] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    getExamReadiness({ db, user: { id: user.id }, profile }, params),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <ReadinessHeader academic={academic} />
      {result.ok ? (
        <ReadinessView readiness={result.readiness} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Exam readiness is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
