import Link from "next/link";
import { ArrowRight, Bookmark, ListChecks } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  examHref,
  importantQuestionsHref,
  quizHref,
} from "@/features/exam-prep/links";
import type {
  ExamPrepSavedAnswers,
  ExamPrepSelection,
} from "@/features/exam-prep/types";

/**
 * D. Practice (quiz) + revision (saved answers). The practice quiz link goes
 * to the base route (no practice deep link); the exam link (Phase 15) carries
 * the current subject/module, which /quiz validates before preselecting.
 */
export function PreparationPractice({
  selection,
  saved,
}: {
  selection: ExamPrepSelection;
  saved: ExamPrepSavedAnswers;
}) {
  const pick = selection.module
    ? `${selection.subject!.name}, Module ${selection.module.number}`
    : selection.subject
      ? selection.subject.name
      : null;
  return (
    <section
      aria-labelledby="exam-prep-practice-heading"
      data-exam-prep-section="practice"
      className="grid gap-4 md:grid-cols-2"
    >
      <Card>
        <CardContent className="flex h-full flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <ListChecks className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2
                id="exam-prep-practice-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Practice
              </h2>
              <p className="text-muted-foreground text-sm">
                {pick
                  ? `Take a timed exam on ${pick}, or open the quiz generator for an untimed practice run.`
                  : "Take a timed exam or a practice quiz on any subject to measure where you stand."}
              </p>
            </div>
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            <Button asChild>
              <Link href={examHref(selection.subject?.id, selection.module?.id)}>
                Take an exam
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={quizHref(selection.subject?.id, selection.module?.id)}>Practice quiz</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent
          className="flex h-full flex-col gap-4 p-5 sm:p-6"
          data-saved-answers={
            saved.count === null
              ? "unknown"
              : saved.count === 0
                ? "empty"
                : "some"
          }
        >
          <div className="flex items-start gap-3">
            <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <Bookmark className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold tracking-tight">Revision</h3>
              {saved.count === 0 ? (
                <p className="text-muted-foreground text-sm">
                  You haven&apos;t saved any answers yet. Save answers you want
                  to revise from the Important Questions and Answers pages.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {saved.count === null
                    ? "Your saved answers are ready for revision."
                    : `${saved.count} saved ${saved.count === 1 ? "answer" : "answers"} ready for revision.`}
                </p>
              )}
            </div>
          </div>
          {saved.count === 0 ? (
            <Button asChild variant="outline" className="mt-auto self-start">
              <Link href={importantQuestionsHref(selection.subject?.id, selection.module?.id)}>
                Browse important questions
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline" className="mt-auto self-start">
              <Link href={saved.href}>
                Review saved answers
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
