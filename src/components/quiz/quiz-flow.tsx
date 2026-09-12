"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Timer } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { generateQuizAction, type ActiveQuiz, type QuizResult } from "@/features/quiz/actions";
import type { AiUsageStatus } from "@/lib/ai";
import type { AcademicProfile, Module, Subject } from "@/types";

import { QuizConfigForm, type QuizSettings } from "./quiz-config-form";
import { ModeSelector, type QuizMode } from "./mode-selector";
import { QuizPlayer } from "./quiz-player";
import { QuizResults } from "./quiz-results";

type Stage = { kind: "configure" } | { kind: "attempt"; quiz: ActiveQuiz } | { kind: "results"; result: QuizResult };

export interface ResumableExam {
  attemptId: string;
  totalQuestions: number;
  secondsRemaining: number;
}

/**
 * Practice: configure → attempt → results, all on /quiz (client state).
 * Exam (Phase 15): configure here, then the attempt lives on
 * /quiz/exam/<attemptId> and the result on /quiz/result/<attemptId>.
 */
export function QuizFlow({
  mode = "practice",
  preselect,
  resumable = [],
  ...props
}: {
  academic: AcademicProfile | null;
  subjects: Subject[];
  subjectsError: string | null;
  initialUsage: AiUsageStatus | null;
  mode?: QuizMode;
  /** Validated deep link (`?subject=&module=`), already scoped to the user's semester by the page. */
  preselect?: { subjectId: string; moduleId?: string; modules?: Module[] };
  resumable?: ResumableExam[];
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ kind: "configure" });
  const [settings, setSettings] = useState<(QuizSettings & { modules: Module[] }) | undefined>();
  const [initial] = useState<(Partial<QuizSettings> & { modules?: Module[] }) | undefined>(() =>
    preselect ? { subjectId: preselect.subjectId, moduleId: preselect.moduleId ?? "", modules: preselect.modules } : undefined
  );
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retrying, startRetry] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);

  const scrollTop = () => requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));

  const retry = () => {
    if (!settings) return setStage({ kind: "configure" });
    setRetryError(null);
    startRetry(async () => {
      const r = await generateQuizAction(settings).catch(() => null);
      if (r?.ok) {
        setStage({ kind: "attempt", quiz: r.quiz });
        scrollTop();
      } else setRetryError(r?.message ?? "Something went wrong on our side. Please try again.");
    });
  };

  return (
    <div ref={topRef} className="scroll-mt-20 space-y-6">
      {stage.kind === "configure" && (
        <>
          <ModeSelector mode={mode} extraParams={{ subject: preselect?.subjectId, module: preselect?.moduleId }} />
          {mode === "exam" && resumable.length > 0 && (
            <Alert>
              <Timer aria-hidden />
              <AlertTitle>You have an exam in progress</AlertTitle>
              <AlertDescription className="gap-2">
                <p>Your answers are saved. Resume it before the time runs out, or start a new one.</p>
                <ul className="flex flex-wrap gap-2">
                  {resumable.map((r) => (
                    <li key={r.attemptId}>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/quiz/exam/${r.attemptId}`}>
                          Resume ({r.totalQuestions} questions, {Math.ceil(r.secondsRemaining / 60)} min left)
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          <QuizConfigForm
            {...props}
            key={mode}
            mode={mode}
            initial={settings ?? initial}
            onGenerated={(quiz, s, modules) => {
              setSettings({ ...s, modules });
              setStage({ kind: "attempt", quiz });
              scrollTop();
            }}
            onExamStarted={(attemptId) => router.push(`/quiz/exam/${attemptId}`)}
          />
        </>
      )}
      {stage.kind === "attempt" && (
        <QuizPlayer
          key={stage.quiz.id}
          quiz={stage.quiz}
          onSubmitted={(result) => {
            setStage({ kind: "results", result });
            scrollTop();
          }}
        />
      )}
      {stage.kind === "results" && (
        <>
          {retryError && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden />
              <AlertTitle>Couldn&apos;t generate a new quiz</AlertTitle>
              <AlertDescription>{retryError}</AlertDescription>
            </Alert>
          )}
          <QuizResults result={stage.result} onRetry={retry} onConfigure={() => setStage({ kind: "configure" })} retrying={retrying} />
        </>
      )}
    </div>
  );
}
