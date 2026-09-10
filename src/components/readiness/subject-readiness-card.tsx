import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { moduleLabel } from "@/features/readiness/core";
import type { ModuleReadiness, SubjectReadiness } from "@/features/readiness/types";
import { importantQuestionsHref, quizHref, studentCornerHref, studyPlanHref } from "@/lib/navigation/academic-context";

import { formatAccuracy, MODULE_STATE_LABEL, plural } from "./readiness-format";
import { ReadinessStatusBadge } from "./readiness-status-badge";

/**
 * One subject's readiness (server component). Every value comes from the
 * DTO; the module breakdown uses a native <details> (keyboard-operable,
 * no client JS). `focusModuleId` highlights the URL-selected module.
 */
export function SubjectReadinessCard({ subject: s, focusModuleId = null, expanded = false }: { subject: SubjectReadiness; focusModuleId?: string | null; expanded?: boolean }) {
  const headingId = `readiness-${s.subjectId}`;
  const focus = s.focusModules[0] ?? null;
  return (
    <Card data-subject-readiness={s.status} data-subject-id={s.subjectId}>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h3 id={headingId} className="text-base font-semibold">
              {s.subjectName}
            </h3>
            {s.subjectCode ? <p className="text-muted-foreground text-xs">{s.subjectCode}</p> : null}
          </div>
          <ReadinessStatusBadge status={s.status} />
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground text-xs">Accuracy</dt>
            <dd className="font-medium tabular-nums">{formatAccuracy(s.accuracy)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Questions</dt>
            <dd className="font-medium tabular-nums">{s.questionsAnswered}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Completed quizzes</dt>
            <dd className="font-medium tabular-nums">{s.completedAttempts}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Modules practised</dt>
            <dd className="font-medium tabular-nums">
              {s.modulesAttempted}/{s.moduleCount}
            </dd>
          </div>
        </dl>

        <p className="text-muted-foreground text-sm" data-explanation>
          {s.explanation}
        </p>

        {s.recentTrend && s.recentTrend !== "insufficient_data" && s.recentAccuracy !== null ? (
          <p className="text-muted-foreground text-xs" data-recent-trend={s.recentTrend}>
            Last 30 days: {s.recentAccuracy}% ({s.recentTrend}
            {s.recentDelta !== null ? `, ${s.recentDelta > 0 ? "+" : ""}${s.recentDelta} pp` : ""})
          </p>
        ) : null}

        {focus && s.status !== "READY" ? (
          <p className="text-sm" data-focus-module={focus.moduleId}>
            <span className="font-medium">{focus.state === "not_attempted" ? "Still to cover:" : "Focus first:"}</span> {moduleLabel(focus)}
            {s.focusModules.length > 1 ? <span className="text-muted-foreground"> (+{s.focusModules.length - 1} more)</span> : null}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href={s.primaryAction.href} data-action={s.primaryAction.kind}>
              {s.primaryAction.label}
            </Link>
          </Button>
          {s.secondaryActions.map((a) => (
            <Button key={a.kind + (a.moduleId ?? "")} asChild size="sm" variant="outline">
              <Link href={a.href} data-action={a.kind}>
                {a.label}
              </Link>
            </Button>
          ))}
        </div>

        {s.modules.length > 0 ? (
          <details open={expanded || undefined} className="rounded-lg border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium underline-offset-4 hover:underline">
              Module status<span className="sr-only"> for {s.subjectName}</span> ({s.modules.length})
            </summary>
            <ul className="divide-y border-t" aria-label={`Modules of ${s.subjectName}`}>
              {s.modules.map((m) => (
                <ModuleRow key={m.moduleId} subjectId={s.subjectId} subjectName={s.subjectName} m={m} focused={m.moduleId === focusModuleId} />
              ))}
            </ul>
          </details>
        ) : (
          <p className="text-muted-foreground text-xs">No modules are listed for this subject yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

function ModuleRow({ subjectId, subjectName, m, focused }: { subjectId: string; subjectName: string; m: ModuleReadiness; focused: boolean }) {
  const name = moduleLabel(m);
  const full = `${subjectName} — ${name}`;
  const actionable = m.state === "needs_improvement" || m.state === "not_attempted" || m.state === "insufficient_data" || m.state === "average";
  return (
    <li className={focused ? "bg-primary/5 px-3 py-2" : "px-3 py-2"} data-module-state={m.state} aria-current={focused ? "true" : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-sm">
          <span className="font-medium">{name}</span> — {MODULE_STATE_LABEL[m.state]}
          {focused ? <span className="text-muted-foreground"> (selected)</span> : null}
        </p>
        <p className="text-muted-foreground text-xs tabular-nums">{m.state === "not_attempted" ? "No completed quiz" : `${formatAccuracy(m.accuracy)} · ${plural(m.questionsAnswered, "question")} · ${plural(m.completedAttempts, "quiz", "quizzes")}`}</p>
      </div>
      {actionable ? (
        <ul className="mt-1 flex flex-wrap gap-x-3 text-xs" aria-label={`Actions for ${full}`}>
          <li>
            <Link href={quizHref(subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
              {m.state === "not_attempted" ? "Start" : "Practice"}
              <span className="sr-only"> {full}</span>
            </Link>
          </li>
          <li>
            <Link href={importantQuestionsHref(subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
              Important questions<span className="sr-only"> for {full}</span>
            </Link>
          </li>
          <li>
            <Link href={studyPlanHref(subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
              Study plan<span className="sr-only"> for {full}</span>
            </Link>
          </li>
          <li>
            <Link href={studentCornerHref(subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
              Study material<span className="sr-only"> for {full}</span>
            </Link>
          </li>
        </ul>
      ) : null}
    </li>
  );
}
