"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { AlertCircle, Loader2, Sparkles } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UpgradeCta } from "@/components/entitlements/upgrade-cta";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  fetchModulesForSubject,
  generateAnswerAction,
  type AskResult,
  type GeneratedAnswerView,
} from "@/features/answers/actions";
import {
  ANSWER_MARKS,
  QUESTION_MAX,
  questionProblem,
  type AskFieldErrors,
} from "@/features/answers/schemas";
import type { AiUsageStatus } from "@/lib/ai";
import { cn } from "@/lib/utils";
import { isUnlimited, type AcademicProfile, type AnswerMarks, type AnswerMode, type Module, type Subject } from "@/types";

import { AnswerView } from "./answer-view";
import { NativeSelect } from "./native-select";

/**
 * Ask AI form + result. One component owns the form state so "Generate
 * again" can return to the form with subject / module / mode / marks intact
 * and the question still editable.
 *
 * Client-side checks only gate the button for UX; the server action
 * re-validates everything (Zod, academic integrity, usage limit).
 */
export function AskForm({
  academic,
  subjects,
  subjectsError,
  initialUsage,
  savedPageAvailable,
}: {
  academic: AcademicProfile | null;
  subjects: Subject[];
  subjectsError: string | null;
  initialUsage: AiUsageStatus | null;
  savedPageAvailable: boolean;
}) {
  const ids = {
    subject: useId(),
    module: useId(),
    question: useId(),
    mode: useId(),
    marks: useId(),
    questionHelp: useId(),
    questionError: useId(),
    status: useId(),
  };

  const [subjectId, setSubjectId] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [modules, setModules] = useState<Module[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [modulesError, setModulesError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<AnswerMode>("exam");
  const [marks, setMarks] = useState<AnswerMarks>(5);
  const [touched, setTouched] = useState(false);
  const [usage, setUsage] = useState<AiUsageStatus | null>(initialUsage);
  const [result, setResult] = useState<GeneratedAnswerView | null>(null);
  const [error, setError] = useState<{ message: string; fieldErrors?: AskFieldErrors } | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  // Load modules when the subject changes; a stale response for a previous
  // subject is ignored via the request counter.
  const moduleReq = useRef(0);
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

  const qProblem = useMemo(() => questionProblem(question), [question]);
  const limitReached = usage !== null && !usage.allowed;
  const canSubmit = !!subjectId && !!moduleId && !qProblem && !pending && !limitReached;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      let r: AskResult;
      try {
        r = await generateAnswerAction({ mode, marks: mode === "exam" ? marks : undefined, subjectId, moduleId, question });
      } catch {
        r = { ok: false, code: "unavailable", message: "Something went wrong on our side. Please try again." };
      }
      inFlight.current = false;
      if (r.usage) setUsage(r.usage);
      if (r.ok) {
        setResult(r.result);
        // Move focus to the answer so screen readers announce it and the
        // page scrolls to the result on mobile.
        requestAnimationFrame(() => resultRef.current?.focus());
      } else {
        setError({ message: r.message, fieldErrors: r.fieldErrors });
      }
    });
  };

  const generateAgain = () => {
    setResult(null);
    setError(null);
    requestAnimationFrame(() => questionRef.current?.focus());
  };

  const questionErr = touched ? (error?.fieldErrors?.question ?? qProblem) : null;
  const selectedSubject = subjects.find((s) => s.id === subjectId);

  return (
    <div className="space-y-6">
      {result && (
        <div ref={resultRef} tabIndex={-1} className="outline-none">
          <AnswerView result={result} onGenerateAgain={generateAgain} showSavedLink={savedPageAvailable} />
        </div>
      )}

      <form onSubmit={submit} noValidate className={cn("grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]", result && "lg:opacity-100")}>
        {/* Context comes first in the mobile reading and focus order. The desktop grid keeps the question column on the left. */}
        {/* ---------------- secondary column ---------------- */}
        <div className="order-1 space-y-6 lg:order-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Academic context</CardTitle>
              <CardDescription>From your profile. Pick the subject and module for this question.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-1.5" aria-label="Your academic profile">
                {academic?.scheme && <Badge variant="secondary">{academic.scheme.name}</Badge>}
                {academic?.branch && <Badge variant="secondary">{academic.branch.code.toUpperCase()}</Badge>}
                {academic?.semester && <Badge variant="secondary">Semester {academic.semester.number}</Badge>}
              </div>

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
                {!subjectsError && subjects.length === 0 && (
                  <p className="text-muted-foreground text-xs">No active subjects found for your semester yet.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={ids.module}>Module</Label>
                <NativeSelect
                  id={ids.module}
                  value={moduleId}
                  onChange={(v) => setModuleId(v)}
                  disabled={pending || !subjectId || modulesLoading || modules.length === 0}
                  placeholder={
                    !subjectId
                      ? "Select a subject first"
                      : modulesLoading
                        ? "Loading modules…"
                        : modules.length === 0
                          ? "No modules for this subject"
                          : "Select a module"
                  }
                  options={modules.map((m) => ({ value: m.id, label: `Module ${m.number} · ${m.name}` }))}
                  aria-busy={modulesLoading}
                />
                {modulesError && <p className="text-destructive text-xs">{modulesError}</p>}
                {selectedSubject && moduleId && (
                  <p className="sr-only">
                    Selected {selectedSubject.name}, {modules.find((m) => m.id === moduleId)?.name}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Answer settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <fieldset className="space-y-2" disabled={pending}>
                <legend id={ids.mode} className="text-sm font-medium">
                  Answer mode
                </legend>
                <RadioGroup
                  aria-labelledby={ids.mode}
                  value={mode}
                  onValueChange={(v) => setMode(v as AnswerMode)}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1"
                >
                  <ModeOption
                    value="exam"
                    current={mode}
                    title="Exam Mode"
                    description="Structured, marks-oriented answer."
                  />
                  <ModeOption
                    value="learn"
                    current={mode}
                    title="Learn Mode"
                    description="Detailed conceptual explanation."
                  />
                </RadioGroup>
              </fieldset>

              <fieldset className="space-y-2" disabled={pending || mode !== "exam"}>
                <legend id={ids.marks} className="text-sm font-medium">
                  Marks{" "}
                  {mode !== "exam" && <span className="text-muted-foreground font-normal">(exam mode only)</span>}
                </legend>
                <RadioGroup
                  aria-labelledby={ids.marks}
                  value={String(marks)}
                  onValueChange={(v) => setMarks(Number(v) as AnswerMarks)}
                  className={cn("grid grid-cols-3 gap-2", mode !== "exam" && "opacity-50")}
                >
                  {ANSWER_MARKS.map((m) => {
                    const id = `${ids.marks}-${m}`;
                    const selected = marks === m;
                    return (
                      <Label
                        key={m}
                        htmlFor={id}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                          "hover:bg-accent/60 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
                          selected && "border-primary bg-primary/5",
                          mode !== "exam" && "cursor-not-allowed"
                        )}
                      >
                        <RadioGroupItem id={id} value={String(m)} className="sr-only" />
                        {m} Marks
                        {selected && <span className="sr-only">(selected)</span>}
                      </Label>
                    );
                  })}
                </RadioGroup>
              </fieldset>
            </CardContent>
          </Card>
        </div>

        {/* ---------------- primary column ---------------- */}
        <div className="order-2 space-y-6 lg:order-1">
          <Card>
            <CardHeader>
              <CardTitle>
                <Label htmlFor={ids.question} className="text-base">
                  What do you want to ask?
                </Label>
              </CardTitle>
              <CardDescription>
                Ask a syllabus question from the selected module. Be specific — include the term, law, algorithm or
                concept you need.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                id={ids.question}
                ref={questionRef}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onBlur={() => setTouched(true)}
                placeholder="Explain the working principle of a semiconductor diode."
                rows={6}
                maxLength={QUESTION_MAX + 200}
                disabled={pending}
                aria-invalid={!!questionErr}
                aria-describedby={cn(ids.questionHelp, questionErr && ids.questionError)}
                className="min-h-36 resize-y text-base sm:text-sm"
              />
              <div className="flex items-start justify-between gap-3 text-xs">
                <p id={ids.questionError} className={cn("text-destructive min-h-4", !questionErr && "sr-only")} aria-live="polite">
                  {questionErr}
                </p>
                <p id={ids.questionHelp} className={cn("text-muted-foreground shrink-0 tabular-nums", question.length > QUESTION_MAX && "text-destructive")}>
                  {question.length.toLocaleString()} / {QUESTION_MAX.toLocaleString()}
                </p>
              </div>

              {error && !error.fieldErrors && (
                <Alert variant="destructive">
                  <AlertCircle aria-hidden />
                  <AlertTitle>Couldn&apos;t generate an answer</AlertTitle>
                  <AlertDescription>{error.message}</AlertDescription>
                </Alert>
              )}
              {error?.fieldErrors && (
                <Alert variant="destructive">
                  <AlertCircle aria-hidden />
                  <AlertTitle>Please check your inputs</AlertTitle>
                  <AlertDescription>
                    {Object.values(error.fieldErrors).join(" ") || error.message}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                <Button type="submit" size="lg" disabled={!canSubmit} className="w-full sm:w-auto" aria-describedby={ids.status}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                  {pending ? "Generating answer..." : "Generate Answer"}
                </Button>
                <p id={ids.status} className="text-muted-foreground text-xs" aria-live="polite">
                  {limitReached
                    ? "You've reached today's answer limit. Please try again tomorrow."
                    : usage
                      ? isUnlimited(usage.limit)
                        ? "Unlimited AI answers on your current plan"
                        : `${usage.remaining} of ${usage.limit} answers left today`
                      : null}
                </p>
              </div>
              {limitReached ? (
                <UpgradeCta
                  compact
                  title="Need more AI answers today?"
                  description="Plus removes the daily Ask AI limit. Your saved answers and Free access stay available."
                />
              ) : null}
            </CardContent>
          </Card>

          {pending && <GeneratingState />}
        </div>
      </form>
    </div>
  );
}

function ModeOption({
  value,
  current,
  title,
  description,
}: {
  value: AnswerMode;
  current: AnswerMode;
  title: string;
  description: string;
}) {
  const id = `mode-${value}`;
  const selected = current === value;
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

const LOADING_HINTS = ["Analyzing your question...", "Structuring your answer...", "Checking VTU exam format..."];

/** Fixed-height loading card (no layout jump) with a rotating hint. */
function GeneratingState() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LOADING_HINTS.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <Card role="status" aria-live="polite" className="border-dashed">
      <CardContent className="flex min-h-28 items-center gap-4 py-6">
        <Loader2 className="text-primary size-6 shrink-0 animate-spin" aria-hidden />
        <div>
          <p className="font-medium">Generating your answer...</p>
          <p className="text-muted-foreground mt-0.5 text-sm">{LOADING_HINTS[i]}</p>
          <p className="text-muted-foreground mt-0.5 text-xs">This usually takes a few seconds.</p>
        </div>
      </CardContent>
    </Card>
  );
}
