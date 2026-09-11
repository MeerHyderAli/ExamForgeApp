import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { READINESS_DEFINITION, READINESS_LABEL, READINESS_STATUSES, type ReadinessStatus } from "@/features/readiness/constants";
import { moduleLabel } from "@/features/readiness/core";
import type { ExamReadiness } from "@/features/readiness/types";
import { readinessHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

import { MODULE_STATE_LABEL } from "./readiness-format";
import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";

import { ReadinessStatusBadge } from "./readiness-status-badge";
import { SubjectReadinessCard } from "./subject-readiness-card";

/** Legend order = product order (best → least evidence); page order stays risk-first. */
const LEGEND_ORDER: readonly ReadinessStatus[] = ["READY", "ALMOST_READY", "NEEDS_REVISION", "BUILDING", "INSUFFICIENT_DATA", "NOT_STARTED"];

/** Server composition of /readiness. Selection is URL state (links); nothing is fetched client-side. */
export function ReadinessView({ readiness: r }: { readiness: ExamReadiness }) {
  if (r.subjects.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-2 p-5">
          <h2 className="font-medium">No subjects are listed for your semester yet.</h2>
          <p className="text-muted-foreground text-sm">Readiness is computed per subject of your current semester. Check your profile if this looks wrong.</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/profile">Open profile</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!r.hasEvidence) return <ReadinessEmptyState />;

  const sel = r.selection.subject;
  const shown = sel ? [sel] : r.subjects;
  return (
    <div className="space-y-8" data-readiness-selection={r.selection.module ? "module" : sel ? "subject" : "all"}>
      {!r.complete ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription>Your history is larger than we load at once, so readiness below is based on partial data and recent-trend checks were skipped.</AlertDescription>
        </Alert>
      ) : null}

      <ReadinessSummary readiness={r} />

      <nav aria-labelledby="readiness-subject-heading" className="space-y-3">
        <h2 id="readiness-subject-heading" className="text-lg font-semibold tracking-tight">
          Subject
        </h2>
        <ul className="flex flex-wrap gap-2">
          <li>
            <ScopeLink href={readinessHref()} active={!sel} label="All subjects" />
          </li>
          {r.subjects.map((s) => (
            <li key={s.subjectId}>
              <ScopeLink href={readinessHref(s.subjectId)} active={sel?.subjectId === s.subjectId} label={s.subjectName} hint={READINESS_LABEL[s.status]} />
            </li>
          ))}
        </ul>
      </nav>

      {sel && r.selection.module ? (
        <Card data-module-focus={r.selection.module.moduleId}>
          <CardContent className="space-y-1 p-5">
            <p className="text-muted-foreground text-xs">Focus module</p>
            <h2 className="font-medium">
              {moduleLabel(r.selection.module)} — {MODULE_STATE_LABEL[r.selection.module.state]}
            </h2>
            <p className="text-muted-foreground text-sm">
              Overall {sel.subjectName} readiness stays <ReadinessStatusBadge status={sel.status} className="align-middle" />; the module is highlighted below.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="readiness-cards-heading" className="space-y-4">
        <h2 id="readiness-cards-heading" className="text-lg font-semibold tracking-tight">
          {sel ? `${sel.subjectName} readiness` : "Readiness by subject"}
        </h2>
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.map((s) => (
            <li key={s.subjectId}>
              <SubjectReadinessCard subject={s} focusModuleId={r.selection.module?.moduleId ?? null} expanded={Boolean(sel)} />
            </li>
          ))}
        </ul>
      </section>

      {r.hasEvidence ? <AssistantLinkCard title="Not sure what to improve?" description="Ask the assistant to explain your readiness status and turn it into a revision plan." cta="Ask what to improve" subjectId={r.selection.subject?.subjectId ?? null} moduleId={r.selection.module?.moduleId ?? null} /> : null}
      <ReadinessLegend />
    </div>
  );
}

function ScopeLink({ href, active, label, hint }: { href: string; active: boolean; label: string; hint?: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      data-scope-option={active ? "selected" : "idle"}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors outline-none",
        "hover:bg-accent/60 focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        active ? "border-primary bg-primary/5 font-medium" : "bg-card"
      )}
    >
      {label}
      {hint ? <span className="text-muted-foreground text-xs">· {hint}</span> : null}
      {active ? <span className="sr-only"> (selected)</span> : null}
    </Link>
  );
}

function ReadinessSummary({ readiness: r }: { readiness: ExamReadiness }) {
  const c = r.overview.counts;
  const cells: [ReadinessStatus, number][] = LEGEND_ORDER.map((s) => [s, c[s]]);
  return (
    <section aria-labelledby="readiness-summary-heading" className="space-y-3">
      <h2 id="readiness-summary-heading" className="text-lg font-semibold tracking-tight">
        Where you stand
      </h2>
      <p className="text-muted-foreground text-sm">
        {r.overview.subjectCount} {r.overview.subjectCount === 1 ? "subject" : "subjects"} in your current semester, judged from completed quizzes only. This is a preparation indicator, not a prediction of exam results.
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-readiness-summary>
        {cells.map(([status, n]) => (
          <div key={status} className="bg-card rounded-xl border p-3" data-summary-status={status}>
            <dt className="text-muted-foreground text-xs">{READINESS_LABEL[status]}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ReadinessLegend() {
  return (
    <section aria-labelledby="readiness-legend-heading" className="space-y-3">
      <h2 id="readiness-legend-heading" className="text-lg font-semibold tracking-tight">
        What the statuses mean
      </h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        {LEGEND_ORDER.filter((s) => READINESS_STATUSES.includes(s)).map((s) => (
          <div key={s} className="flex items-start gap-3">
            <dt className="shrink-0">
              <ReadinessStatusBadge status={s} />
            </dt>
            <dd className="text-muted-foreground text-sm">{READINESS_DEFINITION[s]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ReadinessEmptyState() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-medium">No exam readiness yet.</h2>
          <p className="text-muted-foreground text-sm">Complete a quiz to start measuring your preparation. Readiness is derived from completed quizzes in your current semester.</p>
        </div>
        <Button asChild className="shrink-0">
          <Link href="/quiz">Start practicing</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
