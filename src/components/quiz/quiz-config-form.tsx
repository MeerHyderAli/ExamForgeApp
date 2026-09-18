"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AlertCircle, ListChecks, Loader2 } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { UpgradeCta } from "@/components/entitlements/upgrade-cta";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { fetchModulesForSubject } from "@/features/answers/actions";
import { generateQuizAction, startExamAction, type ActiveQuiz } from "@/features/quiz/actions";
import { EXAM_SECONDS_PER_QUESTION } from "@/features/quiz/exam-schemas";
import { QUIZ_DIFFICULTIES, QUIZ_QUESTION_COUNTS } from "@/features/quiz/schemas";
import type { AiUsageStatus } from "@/lib/ai";
import { cn } from "@/lib/utils";
import { isUnlimited, type AcademicProfile, type Module, type QuizDifficulty, type QuizQuestionCount, type Subject } from "@/types";

export interface QuizSettings {
  subjectId: string;
  moduleId: string;
  difficulty: QuizDifficulty;
  questionCount: QuizQuestionCount;
}

const DIFFICULTY_COPY: Record<QuizDifficulty, { label: string; description: string }> = {
  easy: { label: "Easy", description: "Basic definitions and direct concepts." },
  medium: { label: "Medium", description: "Conceptual understanding and application." },
  hard: { label: "Hard", description: "Deeper conceptual questions and challenging applications." },
};

export function QuizConfigForm({
  academic,
  subjects,
  subjectsError,
  initialUsage,
  initial,
  onGenerated,
  mode = "practice",
  onExamStarted,
}: {
  academic: AcademicProfile | null;
  subjects: Subject[];
  subjectsError: string | null;
  initialUsage: AiUsageStatus | null;
  /** Previous settings (Generate another / Retry). */
  initial?: Partial<QuizSettings> & { modules?: Module[] };
  onGenerated: (quiz: ActiveQuiz, settings: QuizSettings, modules: Module[]) => void;
  /** Phase 15: exam mode uses the same form; generation + usage charge are shared server-side. */
  mode?: "practice" | "exam";
  onExamStarted?: (attemptId: string) => void;
}) {
  const isExam = mode === "exam";
  const ids = { subject: useId(), module: useId(), difficulty: useId(), count: useId(), status: useId() };
  const [subjectId, setSubjectId] = useState(initial?.subjectId ?? "");
  const [moduleId, setModuleId] = useState(initial?.moduleId ?? "");
  const [modules, setModules] = useState<Module[]>(initial?.modules ?? []);
  const [modulesLoading, setModulesLoading] = useState(!!initial?.subjectId && !initial?.modules);
  const [modulesError, setModulesError] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>(initial?.difficulty ?? "medium");
  const [questionCount, setQuestionCount] = useState<QuizQuestionCount>(initial?.questionCount ?? 5);
  const [usage, setUsage] = useState<AiUsageStatus | null>(initialUsage);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const moduleReq = useRef(0);
  const preloaded = useRef(false);
  useEffect(() => {
    // Deep link (`?subject=&module=`): load the module list once so the preselected module can render.
    if (preloaded.current || !initial?.subjectId || initial.modules) return;
    preloaded.current = true;
    const reqId = ++moduleReq.current;
    fetchModulesForSubject(initial.subjectId).then((r) => {
      if (reqId !== moduleReq.current) return;
      setModulesLoading(false);
      if (r.ok) {
        setModules(r.items);
        if (initial.moduleId && !r.items.some((m) => m.id === initial.moduleId)) setModuleId("");
      } else setModulesError(r.message);
    });
  }, [initial]);

  const selectSubject = (next: string) => {
    setSubjectId(next);
    setModuleId("");
    setModules([]);
    setModulesError(null);
    if (!next) return;
    const reqId = ++moduleReq.current;
    setModulesLoading(true);
    fetchModulesForSubject(next).then((r) => {
      if (reqId !== moduleReq.current) return;
      setModulesLoading(false);
      if (r.ok) setModules(r.items);
      else setModulesError(r.message);
    });
  };

  const limitReached = usage !== null && !usage.allowed;
  const canSubmit = !!subjectId && !!moduleId && !pending && !limitReached;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      const config = { subjectId, moduleId, difficulty, questionCount };
      if (isExam) {
        let r: Awaited<ReturnType<typeof startExamAction>>;
        try {
          r = await startExamAction(config);
        } catch {
          r = { ok: false, code: "unavailable", message: "Something went wrong on our side. Please try again." };
        }
        if (r.ok) {
          onExamStarted?.(r.exam.attemptId); // keep pending state until the exam route renders
          return;
        }
        inFlight.current = false;
        setError(r.fieldErrors ? Object.values(r.fieldErrors).join(" ") : r.message);
        return;
      }
      let r: Awaited<ReturnType<typeof generateQuizAction>>;
      try {
        r = await generateQuizAction(config);
      } catch {
        r = { ok: false, code: "unavailable", message: "Something went wrong on our side. Please try again." };
      }
      inFlight.current = false;
      if (r.usage) setUsage(r.usage);
      if (r.ok) onGenerated(r.quiz, config, modules);
      else setError(r.fieldErrors ? Object.values(r.fieldErrors).join(" ") : r.message);
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{isExam ? "Exam settings" : "Quiz settings"}</CardTitle>
            <CardDescription>
              {isExam
                ? `Timed: ${EXAM_SECONDS_PER_QUESTION} seconds per question. Your answers are saved as you go and scored when you submit.`
                : "Choose how challenging and how long your quiz should be."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <fieldset className="space-y-2" disabled={pending}>
              <legend id={ids.difficulty} className="text-sm font-medium">
                Difficulty
              </legend>
              <RadioGroup
                aria-labelledby={ids.difficulty}
                value={difficulty}
                onValueChange={(v) => setDifficulty(v as QuizDifficulty)}
                className="grid gap-2 sm:grid-cols-3"
              >
                {QUIZ_DIFFICULTIES.map((d) => (
                  <CardOption
                    key={d}
                    id={`${ids.difficulty}-${d}`}
                    value={d}
                    selected={difficulty === d}
                    title={DIFFICULTY_COPY[d].label}
                    description={DIFFICULTY_COPY[d].description}
                  />
                ))}
              </RadioGroup>
            </fieldset>

            <fieldset className="space-y-2" disabled={pending}>
              <legend id={ids.count} className="text-sm font-medium">
                Number of questions
              </legend>
              <RadioGroup
                aria-labelledby={ids.count}
                value={String(questionCount)}
                onValueChange={(v) => setQuestionCount(Number(v) as QuizQuestionCount)}
                className="grid grid-cols-2 gap-2"
              >
                {QUIZ_QUESTION_COUNTS.map((n) => (
                  <CardOption
                    key={n}
                    id={`${ids.count}-${n}`}
                    value={String(n)}
                    selected={questionCount === n}
                    title={`${n} questions`}
                    description={isExam ? `${formatMinutes(n * EXAM_SECONDS_PER_QUESTION)} time limit` : n === 5 ? "Quick check (~5 min)" : "Full practice (~10 min)"}
                  />
                ))}
              </RadioGroup>
            </fieldset>

            {error && (
              <Alert variant="destructive">
                <AlertCircle aria-hidden />
                <AlertTitle>{isExam ? "Couldn't start the exam" : "Couldn't generate a quiz"}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <Button type="submit" size="lg" disabled={!canSubmit} className="w-full sm:w-auto" aria-describedby={ids.status}>
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ListChecks aria-hidden />}
                {pending ? (isExam ? "Preparing exam..." : "Generating quiz...") : isExam ? "Start Exam" : "Generate Quiz"}
              </Button>
              <p id={ids.status} className="text-muted-foreground text-xs" aria-live="polite">
                {limitReached
                  ? "You've reached today's quiz generation limit. Please try again tomorrow."
                  : usage
                    ? isUnlimited(usage.limit)
                      ? "Unlimited quiz generations on your current plan"
                      : `${usage.remaining} of ${usage.limit} quizzes left today`
                    : null}
              </p>
            </div>
            {limitReached ? (
              <UpgradeCta
                compact
                title={isExam ? "Need more Exam Simulations today?" : "Need more quizzes today?"}
                description={isExam ? "Plus removes the daily Exam Simulation generation limit." : "Plus removes the daily quiz-generation limit. Exam Simulation uses the same unlimited allowance."}
              />
            ) : null}
          </CardContent>
        </Card>

        {pending && (
          <Card role="status" aria-live="polite" className="border-dashed">
            <CardContent className="flex min-h-28 items-center gap-4 py-6">
              <Loader2 className="text-primary size-6 shrink-0 animate-spin" aria-hidden />
              <div>
                <p className="font-medium">{isExam ? "Preparing your exam..." : "Generating your quiz..."}</p>
                <p className="text-muted-foreground mt-0.5 text-sm">Creating questions from your selected module...</p>
                <p className="text-muted-foreground mt-0.5 text-xs">This usually takes a few seconds.</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Academic context</CardTitle>
          <CardDescription>From your profile. Pick the subject and module to be tested on.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm" aria-label="Your academic profile">
            {[academic?.scheme?.name, academic?.branch?.code?.toUpperCase(), academic?.semester && `Semester ${academic.semester.number}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor={ids.subject}>Subject</Label>
            <NativeSelect
              id={ids.subject}
              value={subjectId}
              onChange={selectSubject}
              disabled={pending || subjects.length === 0}
              placeholder={subjects.length === 0 ? "No subjects available" : "Select a subject"}
              options={subjects.map((s) => ({ value: s.id, label: s.code ? `${s.code} · ${s.name}` : s.name }))}
            />
            {subjectsError && <p className="text-destructive text-xs">{subjectsError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.module}>Module</Label>
            <NativeSelect
              id={ids.module}
              value={moduleId}
              onChange={setModuleId}
              disabled={pending || !subjectId || modulesLoading || modules.length === 0}
              placeholder={!subjectId ? "Select a subject first" : modulesLoading ? "Loading modules…" : modules.length === 0 ? "No modules for this subject" : "Select a module"}
              options={modules.map((m) => ({ value: m.id, label: `Module ${m.number} · ${m.name}` }))}
              aria-busy={modulesLoading}
            />
            {modulesError && <p className="text-destructive text-xs">{modulesError}</p>}
          </div>
          {subjectId && moduleId && (
            <Badge variant="secondary" className="font-normal">
              Ready to generate
            </Badge>
          )}
        </CardContent>
      </Card>
    </form>
  );
}

function formatMinutes(seconds: number): string {
  const m = seconds / 60;
  return Number.isInteger(m) ? `${m} min` : `${Math.floor(m)}½ min`;
}

function CardOption({ id, value, selected, title, description }: { id: string; value: string; selected: boolean; title: string; description: string }) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-left font-normal transition-colors",
        "hover:bg-accent/60 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
        selected && "border-primary bg-primary/5"
      )}
    >
      <RadioGroupItem id={id} value={value} className="mt-0.5" />
      <span className="flex flex-col">
        <span className="text-sm font-medium">
          {title}
          {selected && <span className="sr-only"> (selected)</span>}
        </span>
        <span className="text-muted-foreground text-xs">{description}</span>
      </span>
    </Label>
  );
}
