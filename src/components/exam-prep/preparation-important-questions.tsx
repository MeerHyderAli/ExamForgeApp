import Link from "next/link";
import { ArrowRight, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { answersHref } from "@/features/exam-prep/links";
import type {
  ExamPrepImportantQuestions,
  ExamPrepSelection,
} from "@/features/exam-prep/types";

/**
 * C. Important questions + the answer workflow. The destination has no
 * subject/module URL filter today, so the copy says "use the filters
 * there" rather than implying the link is pre-filtered.
 */
export function PreparationImportantQuestions({
  iq,
  selection,
}: {
  iq: ExamPrepImportantQuestions;
  selection: ExamPrepSelection;
}) {
  const scopeLabel = selection.module
    ? `Module ${selection.module.number}`
    : selection.subject
      ? selection.subject.name
      : "your semester";
  return (
    <section
      aria-labelledby="exam-prep-iq-heading"
      data-exam-prep-section="important-questions"
    >
      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="bg-rose-500/10 text-rose-600 dark:text-rose-400 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <Star className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2
                id="exam-prep-iq-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Important questions
              </h2>
              {!iq.available ? (
                <p className="text-muted-foreground text-sm">
                  Important questions couldn&apos;t be loaded right now.
                </p>
              ) : iq.count === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No important questions have been published for {scopeLabel}{" "}
                  yet. Check back later or explore the study materials above.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {iq.count === null
                    ? "Published questions"
                    : `${iq.count} published ${iq.count === 1 ? "question" : "questions"}`}{" "}
                  for {scopeLabel}.
                  {selection.subject
                    ? " On the Important Questions page, use its filters to narrow to this selection."
                    : ""}
                </p>
              )}
              <p className="text-muted-foreground text-sm">
                Read a question → generate or view its answer → save the useful
                ones → revise them later.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild>
              <Link href={iq.href}>
                Practice important questions
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link
                href={answersHref(selection.subject?.id, selection.module?.id)}
              >
                Generate or view answers
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
