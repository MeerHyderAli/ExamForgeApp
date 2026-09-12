import { Button } from "@/components/ui/button";

import { ExamQuestionNav } from "./exam-question-nav";

/** Pre-submit review: counts, grid to jump back, return or submit. */
export function ExamReview({ answers, onJump, onReturn, onSubmit, pending }: { answers: readonly (number | null)[]; onJump: (i: number) => void; onReturn: () => void; onSubmit: () => void; pending: boolean }) {
  const total = answers.length;
  const answered = answers.filter((a) => a !== null).length;
  return (
    <section aria-labelledby="exam-review-title" className="space-y-4">
      <h2 id="exam-review-title" className="text-lg font-semibold">
        Review before submitting
      </h2>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-md border p-3">
          <dt className="text-muted-foreground">Answered</dt>
          <dd className="text-xl font-semibold tabular-nums">
            {answered} / {total}
          </dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-muted-foreground">Unanswered</dt>
          <dd className="text-xl font-semibold tabular-nums">{total - answered}</dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-sm">Select a question number to go back to it.</p>
      <ExamQuestionNav answers={answers} current={null} onSelect={onJump} label="Review questions" />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onReturn} disabled={pending}>
          Return to exam
        </Button>
        <Button onClick={onSubmit} disabled={pending}>
          Submit exam
        </Button>
      </div>
    </section>
  );
}
