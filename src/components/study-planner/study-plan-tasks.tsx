"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertCircle, ArrowRight, Check, CheckCircle2, Loader2, RotateCcw } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TASK_CTA_LABEL, taskHref } from "@/features/study-planner/links";
import type { StudyPlanTask } from "@/features/study-planner/types";
import { completeStudyTaskAction, uncompleteStudyTaskAction } from "@/features/study-progress/actions";
import { searchHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

import type { StudyPriority } from "@/features/study-planner/types";
import { PriorityBadge } from "./priority-badge";

const PRIORITY_RIBBON: Record<StudyPriority, string> = { P1: "bg-danger", P2: "bg-warning", P3: "bg-info", P4: "bg-muted-foreground/40" };

const EFFORT_LABEL = { quick: "Quick", medium: "Medium", deep: "Deep" } as const;
const TYPE_LABEL: Record<StudyPlanTask["type"], string> = {
  PRACTICE_QUIZ: "Practice quiz",
  REVIEW_IMPORTANT_QUESTIONS: "Important questions",
  REVIEW_SAVED_ANSWERS: "Saved answers",
  STUDY_MATERIAL: "Study material",
  REVIEW_MODULE: "Revision",
};

/**
 * SECTION A (Start here) + SECTION B (ordered task list). Completion is
 * PERSISTED per day (Phase 16, `study_progress`) through server actions;
 * the server validates the task against the current plan. The UI is
 * optimistic and reverts with a message on failure. "Done" is a workflow
 * checkbox — it never changes performance analytics.
 */
export function StudyPlanTasks({
  tasks,
  initialCompleted = [],
  allDoneFallback = null,
}: {
  tasks: readonly StudyPlanTask[];
  initialCompleted?: readonly string[];
  allDoneFallback?: { title: string; href: string; cta: string } | null;
}) {
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set(initialCompleted));
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = (t: StudyPlanTask) => {
    if (busy) return;
    const wasDone = done.has(t.id);
    setError(null);
    setBusy(t.id);
    setDone((prev) => {
      const next = new Set(prev);
      if (wasDone) next.delete(t.id);
      else next.add(t.id);
      return next;
    });
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof completeStudyTaskAction>>;
      try {
        r = await (wasDone ? uncompleteStudyTaskAction(t.id) : completeStudyTaskAction(t.id));
      } catch {
        r = { ok: false, code: "unavailable", message: "Couldn't save that. Check your connection and try again." };
      }
      setBusy(null);
      if (r.ok) {
        setDone((prev) => {
          const next = new Set(prev);
          if (r.done) next.add(t.id);
          else next.delete(t.id);
          return next;
        });
        setAnnounce(`${t.title} marked as ${r.done ? "done" : "not done"}.`);
      } else {
        setDone((prev) => {
          const next = new Set(prev);
          if (wasDone) next.add(t.id);
          else next.delete(t.id);
          return next;
        });
        setError(r.message);
        setAnnounce(`Couldn't save: ${t.title} is still ${wasDone ? "done" : "not done"}.`);
      }
    });
  };

  const startHere = tasks.find((t) => !done.has(t.id)) ?? null;
  const completed = tasks.filter((t) => done.has(t.id)).length;

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>

      <section aria-labelledby="start-here-heading" className="space-y-3">
        <h2 id="start-here-heading" className="text-section-title">
          Start here
        </h2>
        {startHere ? (
          <Card className="border-primary/40" data-start-here={startHere.id}>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PriorityBadge priority={startHere.priority} />
                  <span className="text-muted-foreground text-xs">{TYPE_LABEL[startHere.type]}</span>
                </div>
                <h3 className="text-xl font-semibold">{startHere.title}</h3>
                <p className="text-muted-foreground text-sm">{startHere.reason}</p>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
                <Button asChild>
                  <Link href={taskHref(startHere.action, startHere.subjectId, startHere.moduleId)}>
                    {TASK_CTA_LABEL[startHere.action]}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                {startHere.subjectId ? (
                  <Button asChild variant="outline">
                    <Link href={searchHref(startHere.subjectId, startHere.moduleId)}>Find resources</Link>
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card data-start-here="all-done">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium">All tasks in today&apos;s plan are done.</p>
                <p className="text-muted-foreground text-sm">
                  {allDoneFallback ? "Keep going with a quick revision, or come back after your next quiz — the plan is rebuilt from fresh data." : "Come back after your next quiz — the plan is rebuilt from fresh data."}
                </p>
              </div>
              {allDoneFallback ? (
                <Button asChild variant="outline" className="shrink-0">
                  <Link href={allDoneFallback.href}>
                    {allDoneFallback.cta}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-labelledby="plan-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="plan-heading" className="text-section-title">
            Your study plan
          </h2>
          <p className="text-muted-foreground text-sm" data-progress>
            {completed} of {tasks.length} done today · saved to your progress
          </p>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <ol className="space-y-3">
          {tasks.map((t, i) => {
            const isDone = done.has(t.id);
            const isBusy = busy === t.id;
            return (
              <li key={t.id}>
                <Card className={cn("relative overflow-hidden transition-[opacity,transform] duration-300 motion-reduce:transition-none", isDone && "opacity-70")} data-task-id={t.id} data-task-done={isDone || undefined}>
                  <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1", PRIORITY_RIBBON[t.priority])} />
                  <CardContent className="flex flex-col gap-4 p-5 pl-6 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
                        <PriorityBadge priority={t.priority} />
                        <span className="text-muted-foreground">{TYPE_LABEL[t.type]}</span>
                        <span className="text-muted-foreground">· {EFFORT_LABEL[t.effort]} effort</span>
                        {isDone ? <span className="text-muted-foreground">· Done</span> : null}
                      </div>
                      {t.subjectName ? (
                        <p className="text-muted-foreground text-sm">
                          {t.subjectName}
                          {t.moduleNumber !== null ? ` · Module ${t.moduleNumber}` : ""}
                          {t.moduleName ? ` — ${t.moduleName}` : ""}
                        </p>
                      ) : null}
                      <h3 className={cn("flex items-center gap-2 font-medium", isDone && "text-muted-foreground line-through")}>
                        {isDone ? <CheckCircle2 className="text-success ef-fade-in size-4 shrink-0" aria-hidden="true" /> : null}
                        {t.title}
                      </h3>
                      <p className="text-muted-foreground text-sm">{t.reason}</p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
                      <Button asChild variant={isDone ? "outline" : "default"} size="sm">
                        <Link href={taskHref(t.action, t.subjectId, t.moduleId)}>
                          {TASK_CTA_LABEL[t.action]}
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                      {t.subjectId ? (
                        <Button asChild variant="outline" size="sm">
                          <Link href={searchHref(t.subjectId, t.moduleId)}>Find resources</Link>
                        </Button>
                      ) : null}
                      <Button type="button" variant="ghost" size="sm" aria-pressed={isDone} aria-busy={isBusy || undefined} disabled={busy !== null && !isBusy} onClick={() => toggle(t)}>
                        {isBusy ? <Loader2 className="animate-spin" aria-hidden="true" /> : isDone ? <RotateCcw aria-hidden="true" /> : <Check aria-hidden="true" />}
                        {isDone ? "Mark not done" : "Mark done"}
                        <span className="sr-only">: {t.title}</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
