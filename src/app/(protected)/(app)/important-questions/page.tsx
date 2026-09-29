import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Search } from "lucide-react";

import { StudentQuestionList } from "@/components/important-questions/student-question-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listMyImportantQuestions, listMySubjectsWithModules, type StudentQuestionContext } from "@/features/important-questions/core";
import { academicContextFromParams, searchHref } from "@/lib/navigation/academic-context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Important Questions" };

/**
 * /important-questions — published, module-wise important questions for the
 * student's own scheme/branch/semester (Phase 11C).
 *
 * Server page → requireOnboardedUser() → core → `student_important_questions`
 * view. The scope comes from the session profile; filters only narrow the
 * already-authorised list and are applied client-side over the DTOs (no
 * internal metadata exists on them).
 */
export default async function ImportantQuestionsPage({ searchParams }: PageProps<"/important-questions">) {
  const [{ profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const db = await createClient();
  const ctx: StudentQuestionContext = { db, scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id } };

  const academic = profile.academic;
  const [questions, subjects] = await Promise.all([
    listMyImportantQuestions(ctx, { limit: 500 }),
    listMySubjectsWithModules(ctx),
  ]);

  // Phase 17: `?subject=&module=` is navigation context only — resolved against the
  // student's own subject tree (loaded above from the profile scope); anything
  // else falls back (bad module → subject kept, bad subject → no filter).
  const { context } = academicContextFromParams(params, subjects.ok ? subjects.items : []);

  return (
    <div className="page-container space-y-6">
      <header className="space-y-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-page-title">Important Questions</h1>
            <p className="text-muted-foreground mt-1">Curated based on syllabus and previous question patterns</p>
          </div>
          <Button asChild variant="secondary" className="w-full sm:w-auto">
            <Link href={searchHref(context.subjectId, context.moduleId, { type: "important-question" })}>
              <Search className="size-4" aria-hidden />
              Search questions
            </Link>
          </Button>
        </div>
        {academic && (academic.scheme || academic.branch || academic.semester) ? (
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {academic.scheme ? <Badge variant="secondary">{academic.scheme.name}</Badge> : null}
            {academic.branch ? (
              <>
                {academic.scheme ? <span aria-hidden="true">·</span> : null}
                <span className="text-foreground font-medium">{academic.branch.name}</span>
              </>
            ) : null}
            {academic.semester ? (
              <>
                <span aria-hidden="true">·</span>
                <span>Semester {academic.semester.number}</span>
              </>
            ) : null}
          </p>
        ) : (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <AlertCircle className="size-4" aria-hidden="true" />
            Your academic details are unavailable right now.
          </p>
        )}
      </header>
      {questions.ok ? (
        <StudentQuestionList questions={questions.items} subjects={subjects.ok ? subjects.items : []} initialContext={context} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Important questions are temporarily unavailable.</AlertTitle>
          <AlertDescription>{questions.message} Refresh the page to try again.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
