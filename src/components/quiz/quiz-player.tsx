"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, Send } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { submitQuizAction, type ActiveQuiz, type QuizResult } from "@/features/quiz/actions";
import { capitalize } from "@/lib/format";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"] as const;

/**
 * One-question-at-a-time player. Selected answers live in memory for the
 * attempt (a refresh resets, by design for the MVP). The payload never
 * contains answer keys; the server scores on submit.
 */
export function QuizPlayer({ quiz, onSubmitted }: { quiz: ActiveQuiz; onSubmitted: (result: QuizResult) => void }) {
  const total = quiz.questions.length;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => Array(total).fill(null));
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ids = { question: useId(), live: useId() };

  const answered = answers.filter((a) => a !== null).length;
  const unanswered = total - answered;
  const q = quiz.questions[index];
  const isLast = index === total - 1;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: false });
  }, [index]);

  const go = (i: number) => {
    setConfirming(false);
    setIndex(Math.min(total - 1, Math.max(0, i)));
  };

  const submit = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof submitQuizAction>>;
      try {
        r = await submitQuizAction({ quizId: quiz.id, answers });
      } catch {
        r = { ok: false, code: "unavailable", message: "Something went wrong on our side. Please try again." };
      }
      inFlight.current = false;
      if (r.ok) onSubmitted(r.result);
      else {
        setConfirming(false);
        setError(r.message);
      }
    });
  };

  const requestSubmit = () => {
    if (unanswered > 0) setConfirming(true);
    else submit();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">{capitalize(quiz.difficulty)}</Badge>
        <span className="text-muted-foreground">
          {quiz.subject.name} · Module {quiz.module.number}: {quiz.module.name}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">
            Question {index + 1} of {total}
          </span>
          <span className="text-muted-foreground" id={ids.live} aria-live="polite">
            {answered} of {total} answered
          </span>
        </div>
        <Progress value={(answered / total) * 100} aria-label={`${answered} of ${total} questions answered`} />
      </div>

      {/* question navigator */}
      <nav aria-label="Questions">
        <ol className="flex flex-wrap gap-2">
          {quiz.questions.map((_, i) => {
            const done = answers[i] !== null;
            const current = i === index;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={current ? "step" : undefined}
                  aria-label={`Question ${i + 1}${done ? ", answered" : ", not answered"}${current ? ", current" : ""}`}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-md border text-sm font-medium transition-colors",
                    "hover:bg-accent focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                    done && "border-primary/40 bg-primary/10",
                    current && "ring-primary ring-2 ring-offset-2"
                  )}
                >
                  {done ? (
                    <span className="flex items-center gap-0.5">
                      {i + 1}
                      <Check className="size-3" aria-hidden />
                    </span>
                  ) : (
                    i + 1
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Card>
        <CardHeader className="pb-2">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Question {index + 1}</p>
          <h2 ref={headingRef} tabIndex={-1} id={ids.question} className="text-base font-semibold leading-snug outline-none sm:text-lg">
            {q.question}
          </h2>
        </CardHeader>
        <CardContent>
          <RadioGroup
            key={index}
            aria-labelledby={ids.question}
            value={answers[index] === null ? "" : String(answers[index])}
            onValueChange={(v) => setAnswers((prev) => prev.map((a, i) => (i === index ? Number(v) : a)))}
            className="gap-2"
            disabled={pending}
          >
            {q.options.map((opt, oi) => {
              const id = `q${index}-o${oi}`;
              const selected = answers[index] === oi;
              return (
                <Label
                  key={oi}
                  htmlFor={id}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm leading-6 font-normal transition-colors",
                    "hover:bg-accent/60 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
                    selected && "border-primary bg-primary/5"
                  )}
                >
                  <RadioGroupItem id={id} value={String(oi)} className="mt-1" />
                  <span className="text-muted-foreground w-5 shrink-0 font-semibold">{LETTERS[oi]}.</span>
                  <span className="min-w-0 flex-1 break-words">
                    {opt}
                    {selected && <span className="sr-only"> (selected)</span>}
                  </span>
                </Label>
              );
            })}
          </RadioGroup>
        </CardContent>
        <CardFooter className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="outline" onClick={() => go(index - 1)} disabled={index === 0 || pending} className="w-full sm:w-auto">
            <ArrowLeft aria-hidden /> Previous
          </Button>
          {isLast ? (
            <Button type="button" onClick={requestSubmit} disabled={pending} className="w-full sm:w-auto">
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              {pending ? "Submitting..." : "Submit Quiz"}
            </Button>
          ) : (
            <Button type="button" onClick={() => go(index + 1)} disabled={pending} className="w-full sm:w-auto">
              Next <ArrowRight aria-hidden />
            </Button>
          )}
        </CardFooter>
      </Card>

      {confirming && (
        <Alert role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-desc">
          <AlertCircle aria-hidden />
          <AlertTitle id="confirm-title">
            You have {unanswered} unanswered {unanswered === 1 ? "question" : "questions"}.
          </AlertTitle>
          <AlertDescription id="confirm-desc">
            <p>Submit anyway? Unanswered questions will be marked incorrect.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => go(answers.findIndex((a) => a === null))} autoFocus>
                Review Quiz
              </Button>
              <Button type="button" size="sm" onClick={submit} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Submit Anyway
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Couldn&apos;t submit your quiz</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
