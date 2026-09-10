import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { StudentQuestionList } from "@/components/important-questions/student-question-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listMyImportantQuestions, listMySubjectsWithModules, type StudentQuestionContext } from "@/features/important-questions/core";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { academicContextFromParams } from "@/lib/navigation/academic-context";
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
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const db = await createClient();
  const ctx: StudentQuestionContext = { db, scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id } };

  const [academic, questions, subjects] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    listMyImportantQuestions(ctx, { limit: 500 }),
    listMySubjectsWithModules(ctx),
  ]);

  // Phase 17: `?subject=&module=` is navigation context only — resolved against the
  // student's own subject tree (loaded above from the profile scope); anything
  // else falls back (bad module → subject kept, bad subject → no filter).
  const { context } = academicContextFromParams(params, subjects.ok ? subjects.items : []);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Important Questions</h1>
          <p className="text-muted-foreground mt-1">Curated based on syllabus and previous question patterns</p>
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
