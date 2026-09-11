import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { ExamPrepHeader } from "@/components/exam-prep/exam-prep-header";
import { ExamPrepView } from "@/components/exam-prep/exam-prep-view";
import { PreparationRecentProgress } from "@/components/exam-prep/preparation-recent-progress";
import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";
import { ReadinessLinkCard } from "@/components/readiness/readiness-link-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getExamPrepWorkspace } from "@/features/exam-prep/core";
import { requireOnboardedUser } from "@/features/profile/guards";
import { EXAM_PREP_RECENT_LIMIT } from "@/features/study-progress/constants";
import { getRecentProgressSummary } from "@/features/study-progress/core";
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
  // Phase 16: concise recent-progress card, scoped to the validated subject selection.
  const selectedSubject = result.ok ? result.workspace.selection.subject : null;
  const recent = result.ok && result.workspace.subjects.length > 0
    ? await getRecentProgressSummary({ db, user: { id: user.id }, profile }, { subjectId: selectedSubject?.id ?? null, limit: EXAM_PREP_RECENT_LIMIT }).catch(() => null)
    : null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <ExamPrepHeader academic={academic} />
      {result.ok ? (
        <>
          <ExamPrepView workspace={result.workspace} />
          {recent ? <PreparationRecentProgress summary={recent} subjectName={selectedSubject?.name ?? null} now={new Date()} /> : null}
          {result.workspace.subjects.length > 0 ? (
            <ReadinessLinkCard
              title={selectedSubject ? `How prepared are you for ${selectedSubject.name}?` : "How prepared are you?"}
              cta="View readiness"
              subjectId={selectedSubject?.id ?? null}
              moduleId={result.workspace.selection.module?.id ?? null}
            />
          ) : null}
          {result.workspace.subjects.length > 0 ? (
            <AssistantLinkCard subjectId={selectedSubject?.id ?? null} moduleId={result.workspace.selection.module?.id ?? null} />
          ) : null}
        </>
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
