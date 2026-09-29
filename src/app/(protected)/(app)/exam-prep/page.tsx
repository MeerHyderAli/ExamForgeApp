import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, FileQuestion, Search } from "lucide-react";

import { ExamPrepHeader } from "@/components/exam-prep/exam-prep-header";
import { ExamPrepView } from "@/components/exam-prep/exam-prep-view";
import { PreparationRecentProgress } from "@/components/exam-prep/preparation-recent-progress";
import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";
import { ReadinessLinkCard } from "@/components/readiness/readiness-link-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PyqCoverageCard } from "@/components/pyqs/pyq-coverage-card";
import { PyqQuestionInsightCard } from "@/components/pyqs/pyq-question-insight-card";
import { getExamPrepWorkspace } from "@/features/exam-prep/core";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadStudentPyqCoverageInsight, loadStudentPyqQuestionInsight } from "@/features/pyqs/analytics-server";
import { pyqHref } from "@/features/pyqs/core";
import { EXAM_PREP_RECENT_LIMIT } from "@/features/study-progress/constants";
import { getRecentProgressSummary } from "@/features/study-progress/core";
import { searchHref } from "@/lib/navigation/academic-context";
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
  const academic = profile.academic;
  const db = await createClient();
  const params = await searchParams;

  const result = await getExamPrepWorkspace({ db, user: { id: user.id }, profile }, params);
  // Phase 16: concise recent-progress card, scoped to the validated subject selection.
  const selectedSubject = result.ok ? result.workspace.selection.subject : null;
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
    : "/pyqs";
  const recent = result.ok && result.workspace.subjects.length > 0
    ? await getRecentProgressSummary({ db, user: { id: user.id }, profile }, { subjectId: selectedSubject?.id ?? null, limit: EXAM_PREP_RECENT_LIMIT }).catch(() => null)
    : null;

  return (
    <div className="page-container space-y-8">
      <ExamPrepHeader academic={academic} />
      {result.ok ? (
        <>
          <ExamPrepView workspace={result.workspace} />
          {selectedSubject ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                    <Search className="size-5" aria-hidden />
                  </span>
                  <div className="space-y-1">
                    <h2 className="font-medium">Find resources for this subject</h2>
                    <p className="text-muted-foreground text-sm">Search notes, PYQs, important questions and answers while preserving this validated Exam Prep context.</p>
                  </div>
                </div>
                <Button asChild variant="outline" className="shrink-0">
                  <Link href={searchHref(selectedSubject.id, result.workspace.selection.module?.id ?? null)}>Search resources</Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}
          {pyqInsight && selectedSubject ? (
            <PyqCoverageCard
              title="PYQ Coverage"
              description={`Observed PYQ coverage for ${selectedSubject.name}. These counts describe stored published papers only; they are not predictions.`}
              insight={pyqInsight}
              href={subjectPyqHref}
              cta="View Subject PYQs"
              emptyMessage="No published PYQs are currently available for this subject."
            />
          ) : (
            <Card>
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                    <FileQuestion className="size-5" aria-hidden />
                  </span>
                  <div className="space-y-1">
                    <h2 className="font-medium">Previous Year Questions</h2>
                    <p className="text-muted-foreground text-sm">Open PYQs filtered to your branch, semester and selected subject where available.</p>
                  </div>
                </div>
                <Button asChild variant="outline" className="shrink-0"><Link href="/pyqs">Open PYQs</Link></Button>
              </CardContent>
            </Card>
          )}
          {selectedSubject ? (
            <PyqQuestionInsightCard
              title="PYQ Question Insights"
              description={`Verified extracted question counts for ${selectedSubject.name}. Repeats mean exact normalized text only; they are not predictions.`}
              insight={pyqQuestionInsight}
              href={subjectPyqHref}
            />
          ) : null}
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
