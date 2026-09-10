import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";

import type { ReviewQuestion } from "@/features/quiz/core";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"] as const;

/** Post-submission review only: selected vs correct, with the generator's explanation when present. */
export function ExamQuestionReview({ questions }: { questions: readonly ReviewQuestion[] }) {
  return (
    <ol className="space-y-4">
      {questions.map((q, i) => {
        const state = q.selected === null ? "unanswered" : q.isCorrect ? "correct" : "incorrect";
        const Icon = state === "correct" ? CheckCircle2 : state === "incorrect" ? XCircle : MinusCircle;
        return (
          <li key={i} className="rounded-lg border p-4">
            <div className="flex items-start gap-2">
              <Icon className={cn("mt-0.5 size-5 shrink-0", state === "correct" && "text-emerald-600", state === "incorrect" && "text-destructive", state === "unanswered" && "text-muted-foreground")} aria-hidden />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-medium">
                  <span className="text-muted-foreground mr-1">{i + 1}.</span>
                  {q.question}
                  <span className="sr-only">. {state === "correct" ? "Correct" : state === "incorrect" ? "Incorrect" : "Not answered"}</span>
                </p>
                <ul className="space-y-1 text-sm">
                  {q.options.map((opt, j) => {
                    const isCorrect = j === q.correctAnswer;
                    const isSelected = j === q.selected;
                    return (
                      <li key={j} className={cn("rounded-md border px-3 py-1.5", isCorrect && "border-emerald-600/50 bg-emerald-50 dark:bg-emerald-950/30", isSelected && !isCorrect && "border-destructive/50 bg-destructive/5")}>
                        <span className="text-muted-foreground mr-1.5 font-medium">{LETTERS[j]}.</span>
                        {opt}
                        {isCorrect && <span className="ml-2 text-xs font-medium">(correct answer)</span>}
                        {isSelected && !isCorrect && <span className="ml-2 text-xs font-medium">(your answer)</span>}
                        {isSelected && isCorrect && <span className="ml-2 text-xs font-medium">(your answer)</span>}
                      </li>
                    );
                  })}
                </ul>
                {q.selected === null && <p className="text-muted-foreground text-xs">You didn&apos;t answer this question.</p>}
                {q.explanation && (
                  <p className="text-muted-foreground text-sm">
                    <span className="text-foreground font-medium">Explanation: </span>
                    {q.explanation}
                  </p>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
