"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TASK_CTA_LABEL, taskHref } from "@/features/study-planner/links";
import type { StudyPlanTask } from "@/features/study-planner/types";
import { cn } from "@/lib/utils";

import { PriorityBadge } from "./priority-badge";

const EFFORT_LABEL = { quick: "Quick", medium: "Medium", deep: "Deep" } as const;
const TYPE_LABEL: Record<StudyPlanTask["type"], string> = {
  PRACTICE_QUIZ: "Practice quiz",
  REVIEW_IMPORTANT_QUESTIONS: "Important questions",
  REVIEW_SAVED_ANSWERS: "Saved answers",
  STUDY_MATERIAL: "Study material",
  REVIEW_MODULE: "Revision",
};

/**
 * SECTION A (Start here) + SECTION B (ordered task list) with session-only
 * completion state. Completion lives in React state for this page visit
 * only: it is a workflow checkbox, NOT academic activity — nothing is
 * written anywhere and analytics are unaffected. A reload resets it, and
 * the UI says so.
 */
export function StudyPlanTasks({ tasks }: { tasks: readonly StudyPlanTask[] }) {
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const [announce, setAnnounce] = useState("");

  const toggle = (t: StudyPlanTask) => {
    setDone((prev) => {
      const next = new Set(prev);
      const nowDone = !next.has(t.id);
      if (nowDone) next.add(t.id);
      else next.delete(t.id);
      setAnnounce(`${t.title} marked as ${nowDone ? "done" : "not done"}.`);
      return next;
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
        <h2 id="start-here-heading" className="text-lg font-semibold tracking-tight">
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
              <Button asChild className="shrink-0">
                <Link href={taskHref(startHere.action, startHere.subjectId)}>
                  {TASK_CTA_LABEL[startHere.action]}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-5">
              <p className="font-medium">All tasks in this plan are marked done.</p>
              <p className="text-muted-foreground text-sm">Come back after your next quiz — the plan is rebuilt from fresh data.</p>
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-labelledby="plan-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="plan-heading" className="text-lg font-semibold tracking-tight">
            Your study plan
          </h2>
          <p className="text-muted-foreground text-sm" data-progress>
            {completed} of {tasks.length} done · progress resets when you leave this page
          </p>
        </div>
        <ol className="space-y-3">
          {tasks.map((t, i) => {
            const isDone = done.has(t.id);
            return (
              <li key={t.id}>
                <Card className={cn(isDone && "opacity-70")} data-task-id={t.id} data-task-done={isDone || undefined}>
                  <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
                        <PriorityBadge priority={t.priority} />
                        <span className="text-muted-foreground">{TYPE_LABEL[t.type]}</span>
                        <span className="text-muted-foreground">· {EFFORT_LABEL[t.effort]} effort</span>
                      </div>
                      {t.subjectName ? (
                        <p className="text-muted-foreground text-sm">
                          {t.subjectName}
                          {t.moduleNumber !== null ? ` · Module ${t.moduleNumber}` : ""}
                          {t.moduleName ? ` — ${t.moduleName}` : ""}
                        </p>
                      ) : null}
                      <h3 className={cn("font-medium", isDone && "line-through")}>{t.title}</h3>
                      <p className="text-muted-foreground text-sm">{t.reason}</p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
                      <Button asChild variant={isDone ? "outline" : "default"} size="sm">
                        <Link href={taskHref(t.action, t.subjectId)}>
                          {TASK_CTA_LABEL[t.action]}
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-pressed={isDone} onClick={() => toggle(t)}>
                        {isDone ? <RotateCcw aria-hidden="true" /> : <Check aria-hidden="true" />}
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
