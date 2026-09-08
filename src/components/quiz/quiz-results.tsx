import Link from "next/link";
import { CheckCircle2, LayoutDashboard, RotateCcw, Settings2, XCircle, MinusCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuizResult } from "@/features/quiz/actions";
import { capitalize } from "@/lib/format";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"] as const;

export function performanceMessage(percentage: number): string {
  if (percentage >= 80) return "Excellent work!";
  if (percentage >= 50) return "Good understanding. Review the missed concepts.";
  return "Keep practicing. Try reviewing this module again.";
}

export function QuizResults({
  result,
  onRetry,
  onConfigure,
  retrying,
}: {
  result: QuizResult;
  onRetry: () => void;
  onConfigure: () => void;
  retrying: boolean;
}) {
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader className="bg-muted/30 border-b">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">{capitalize(result.difficulty)}</Badge>
            <span className="text-muted-foreground">
              {result.subject.name} · Module {result.module.number}: {result.module.name}
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-2 py-8 text-center" role="status">
          <p className="text-muted-foreground text-sm font-medium uppercase tracking-wide">Your score</p>
          <p className="text-5xl font-semibold tabular-nums tracking-tight">
            {result.score} <span className="text-muted-foreground text-3xl">/ {result.total}</span>
          </p>
          <p className="text-2xl font-medium tabular-nums">{result.percentage}%</p>
          <p className="text-muted-foreground mt-1">{performanceMessage(result.percentage)}</p>
          {result.answered < result.total && (
            <p className="text-muted-foreground text-xs">
              {result.total - result.answered} unanswered
            </p>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Result actions">
        <Button onClick={onRetry} disabled={retrying}>
          <RotateCcw className={cn(retrying && "animate-spin")} aria-hidden /> {retrying ? "Generating new quiz..." : "Retry Quiz"}
        </Button>
        <Button variant="outline" onClick={onConfigure} disabled={retrying}>
          <Settings2 aria-hidden /> Generate Another Quiz
        </Button>
        <Button variant="ghost" asChild>
          <Link href="/dashboard">
            <LayoutDashboard aria-hidden /> Back to Dashboard
          </Link>
        </Button>
      </div>

      <section aria-labelledby="review-heading" className="space-y-4">
        <h2 id="review-heading" className="text-lg font-semibold tracking-tight">
          Review answers
        </h2>
        <ol className="space-y-4">
          {result.questions.map((q, i) => {
            const status = q.selected === null ? "skipped" : q.isCorrect ? "correct" : "incorrect";
            return (
              <li key={i}>
                <Card className={cn(status === "correct" && "border-emerald-500/40", status === "incorrect" && "border-destructive/40")}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <CardTitle className="text-base leading-snug">
                        <span className="text-muted-foreground mr-2 text-sm font-medium">Question {i + 1}</span>
                        {q.question}
                      </CardTitle>
                      <StatusBadge status={status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <ul className="space-y-1.5">
                      {q.options.map((opt, oi) => {
                        const isCorrect = oi === q.correctAnswer;
                        const isSelected = oi === q.selected;
                        return (
                          <li
                            key={oi}
                            className={cn(
                              "flex items-start gap-2 rounded-md border px-3 py-2 leading-6",
                              isCorrect && "border-emerald-500/50 bg-emerald-500/5",
                              isSelected && !isCorrect && "border-destructive/50 bg-destructive/5"
                            )}
                          >
                            <span className="text-muted-foreground w-5 shrink-0 font-semibold">{LETTERS[oi]}.</span>
                            <span className="min-w-0 flex-1 break-words">{opt}</span>
                            {isCorrect && (
                              <span className="flex shrink-0 items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="size-4" aria-hidden /> Correct answer
                              </span>
                            )}
                            {isSelected && !isCorrect && (
                              <span className="text-destructive flex shrink-0 items-center gap-1">
                                <XCircle className="size-4" aria-hidden /> Your answer
                              </span>
                            )}
                            {isSelected && isCorrect && <span className="sr-only">Your answer</span>}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="grid gap-1 sm:grid-cols-2">
                      <p>
                        <span className="text-muted-foreground">Your answer: </span>
                        {q.selected === null ? <em>Not answered</em> : `${LETTERS[q.selected]}. ${q.options[q.selected]}`}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Correct answer: </span>
                        {LETTERS[q.correctAnswer]}. {q.options[q.correctAnswer]}
                      </p>
                    </div>
                    <div className="bg-muted/50 rounded-md p-3 leading-6">
                      <span className="font-medium">Explanation: </span>
                      {q.explanation}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: "correct" | "incorrect" | "skipped" }) {
  if (status === "correct")
    return (
      <Badge className="shrink-0 gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
        <CheckCircle2 className="size-3" aria-hidden /> Correct
      </Badge>
    );
  if (status === "incorrect")
    return (
      <Badge variant="destructive" className="shrink-0 gap-1">
        <XCircle className="size-3" aria-hidden /> Incorrect
      </Badge>
    );
  return (
    <Badge variant="outline" className="shrink-0 gap-1">
      <MinusCircle className="size-3" aria-hidden /> Skipped
    </Badge>
  );
}
