"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronLeft, ChevronRight, ListChecks } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { saveExamAnswerAction, submitExamAction, type ActiveExam } from "@/features/quiz/actions";
import { cn } from "@/lib/utils";

import { ExamHeader } from "./exam-header";
import { ExamQuestionNav } from "./exam-question-nav";
import { ExamReview } from "./exam-review";
import { ExamSubmitDialog } from "./exam-submit-dialog";

const LETTERS = ["A", "B", "C", "D"] as const;
const GENERIC = "Something went wrong on our side. Please try again.";

/**
 * In-progress exam. Every answer is saved to the server (the attempt row)
 * as it's chosen, so refresh/navigation resumes at /quiz/exam/<attemptId>.
 * The server owns the question set, the deadline and the score.
 */
export function ExamRunner({ exam }: { exam: ActiveExam }) {
  const router = useRouter();
  const total = exam.questions.length;
  const [index, setIndex] = useState(() => Math.max(0, exam.answers.findIndex((a) => a === null)));
  const [answers, setAnswers] = useState<(number | null)[]>(exam.answers);
  const [view, setView] = useState<"question" | "review">("question");
  const [confirming, setConfirming] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitBtnRef = useRef<HTMLButtonElement>(null);
  const ids = { question: useId(), live: useId() };

  const answered = answers.filter((a) => a !== null).length;
  const unanswered = total - answered;
  const q = exam.questions[index];

  useEffect(() => {
    if (view === "question") headingRef.current?.focus();
  }, [index, view]);

  // Navigation-away warning is only a courtesy: progress is already on the server.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  const finish = useCallback(
    (reason: "user" | "timer") => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSubmitError(null);
      startTransition(async () => {
        let r: Awaited<ReturnType<typeof submitExamAction>>;
        try {
          r = await submitExamAction(reason === "user" ? { attemptId: exam.attemptId, answers } : { attemptId: exam.attemptId });
        } catch {
          r = { ok: false, code: "unavailable", message: GENERIC };
        }
        inFlight.current = false;
        if (r.ok) {
          window.onbeforeunload = null;
          router.replace(`/quiz/result/${exam.attemptId}`);
        } else if (r.code === "not_found") {
          setSubmitError("Your session may have expired. Please sign in again; your saved answers are kept.");
        } else {
          setConfirming(false);
          setSubmitError(r.message);
        }
      });
    },
    [answers, exam.attemptId, router]
  );
  const onExpire = useCallback(() => finish("timer"), [finish]);

  const choose = (value: string) => {
    const selected = Number(value);
    const prev = answers[index];
    const next = answers.slice();
    next[index] = selected;
    setAnswers(next);
    setSaveError(null);
    saveExamAnswerAction({ attemptId: exam.attemptId, questionIndex: index, selected })
      .then((r) => {
        if (r.ok) return setAnswers(r.answers);
        if (r.code === "completed") {
          router.replace(`/quiz/result/${exam.attemptId}`);
          return;
        }
        setAnswers((cur) => {
          const rolled = cur.slice();
          rolled[index] = prev;
          return rolled;
        });
        setSaveError(r.message);
      })
      .catch(() => {
        setAnswers((cur) => {
          const rolled = cur.slice();
          rolled[index] = prev;
          return rolled;
        });
        setSaveError("Your answer couldn't be saved. Check your connection and choose it again.");
      });
  };

  const go = (i: number) => {
    setConfirming(false);
    setView("question");
    setIndex(Math.min(total - 1, Math.max(0, i)));
  };

  return (
    <div className="space-y-4">
      <ExamHeader subject={exam.subject.name} module={exam.module} difficulty={exam.difficulty} secondsRemaining={exam.secondsRemaining} onExpire={onExpire} />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">{view === "review" ? "Review" : `Question ${index + 1} of ${total}`}</span>
          <span className="text-muted-foreground" id={ids.live} aria-live="polite">
            {answered} of {total} answered
          </span>
        </div>
        <Progress value={(answered / total) * 100} aria-label={`${answered} of ${total} questions answered`} />
      </div>

      {saveError && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Answer not saved</AlertTitle>
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      )}
      {submitError && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Couldn&apos;t submit your exam</AlertTitle>
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      )}

      {view === "review" ? (
        <ExamReview
          answers={answers}
          onJump={go}
          onReturn={() => go(index)}
          onSubmit={() => setConfirming(true)}
          pending={pending}
        />
      ) : (
        <>
          <ExamQuestionNav answers={answers} current={index} onSelect={go} />
          <section aria-labelledby={ids.question} className="rounded-lg border p-4 sm:p-6">
            <h2 id={ids.question} ref={headingRef} tabIndex={-1} className="text-base font-medium outline-none sm:text-lg">
              <span className="sr-only">Question {index + 1}. </span>
              {q.question}
            </h2>
            <RadioGroup key={index} value={answers[index] === null ? "" : String(answers[index])} onValueChange={choose} aria-labelledby={ids.question} className="mt-4 gap-2">
              {q.options.map((opt, i) => {
                const id = `${ids.question}-${index}-${i}`;
                const selected = answers[index] === i;
                return (
                  <Label
                    key={id}
                    htmlFor={id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 font-normal transition-colors",
                      "hover:bg-accent/60 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
                      selected && "border-primary bg-primary/5"
                    )}
                  >
                    <RadioGroupItem id={id} value={String(i)} className="mt-0.5" />
                    <span className="text-sm">
                      <span className="text-muted-foreground mr-1.5 font-medium">{LETTERS[i]}.</span>
                      {opt}
                    </span>
                  </Label>
                );
              })}
            </RadioGroup>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0 || pending}>
              <ChevronLeft aria-hidden /> Previous
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setView("review")} disabled={pending}>
                <ListChecks aria-hidden /> Review
              </Button>
              {index < total - 1 ? (
                <Button onClick={() => go(index + 1)} disabled={pending}>
                  Next <ChevronRight aria-hidden />
                </Button>
              ) : (
                <Button ref={submitBtnRef} onClick={() => setConfirming(true)} disabled={pending}>
                  Submit exam
                </Button>
              )}
            </div>
          </div>
        </>
      )}

      {confirming && (
        <ExamSubmitDialog
          unanswered={unanswered}
          pending={pending}
          onCancel={() => {
            setConfirming(false);
            submitBtnRef.current?.focus();
          }}
          onConfirm={() => finish("user")}
        />
      )}
    </div>
  );
}
