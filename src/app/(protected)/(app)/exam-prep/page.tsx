import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { ExamPrepHeader } from "@/components/exam-prep/exam-prep-header";
import { ExamPrepView } from "@/components/exam-prep/exam-prep-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getExamPrepWorkspace } from "@/features/exam-prep/core";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Exam Preparation",
};

/**
 * /exam-prep — exam preparation workspace (Phase 14). Server page →
 * requireOnboardedUser() → exam-prep core (validates ?subject/?module
 * against the student's own subject tree, then reuses the Student Corner,
 * Important Questions, Phase 12A/13 and Phase 12C layers) → DTO → view.
 */
export default async function ExamPrepPage({ searchParams }: PageProps<"/exam-prep">) {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const params = await searchParams;

  const [academic, result] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    getExamPrepWorkspace({ db, user: { id: user.id }, profile }, params),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <ExamPrepHeader academic={academic} />
      {result.ok ? (
        <ExamPrepView workspace={result.workspace} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Exam preparation is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
