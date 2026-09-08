"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { generateQuizAction, type ActiveQuiz, type QuizResult } from "@/features/quiz/actions";
import type { AiUsageStatus } from "@/lib/ai";
import type { AcademicProfile, Module, Subject } from "@/types";

import { QuizConfigForm, type QuizSettings } from "./quiz-config-form";
import { QuizPlayer } from "./quiz-player";
import { QuizResults } from "./quiz-results";

type Stage = { kind: "configure" } | { kind: "attempt"; quiz: ActiveQuiz } | { kind: "results"; result: QuizResult };

/** Configure → attempt → results, all on /quiz. Settings persist across stages. */
export function QuizFlow(props: {
  academic: AcademicProfile | null;
  subjects: Subject[];
  subjectsError: string | null;
  initialUsage: AiUsageStatus | null;
}) {
  const [stage, setStage] = useState<Stage>({ kind: "configure" });
  const [settings, setSettings] = useState<(QuizSettings & { modules: Module[] }) | undefined>();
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
        <QuizConfigForm
          {...props}
          initial={settings}
          onGenerated={(quiz, s, modules) => {
            setSettings({ ...s, modules });
            setStage({ kind: "attempt", quiz });
            scrollTop();
          }}
        />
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
