import Link from "next/link";

import type { ModulePerformance } from "@/features/performance/types";
import { importantQuestionsHref, quizHref, studyPlanHref } from "@/lib/navigation/academic-context";

import { AccuracyBar } from "./accuracy-bar";
import { formatAccuracy, plural } from "./format";
import { PerformanceStatusBadge } from "./performance-status-badge";

export function ModulePerformanceRow({ module: m }: { module: ModulePerformance }) {
  const name = m.moduleNumber !== null ? `Module ${m.moduleNumber} — ${m.moduleName}` : m.moduleName;
  const full = `${m.subjectName} — ${name}`;
  return (
    <li className="space-y-2 py-3" data-module-row={m.moduleId}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-muted-foreground text-xs">
            {m.questionsAttempted === 0 ? "Not attempted yet" : `${plural(m.questionsAttempted, "question")} attempted · ${plural(m.completedAttempts, "quiz", "quizzes")} completed`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold tabular-nums">{formatAccuracy(m.accuracy)}</span>
          <PerformanceStatusBadge status={m.status} />
        </div>
      </div>
      <AccuracyBar name={`${m.subjectName} ${name}`} accuracy={m.accuracy} status={m.status} />
      {/* Phase 17: contextual navigation — each destination validates subject/module against the session's own tree. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label={`Actions for ${full}`}>
        <li>
          <Link href={quizHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Practice<span className="sr-only"> {full}</span>
          </Link>
        </li>
        <li>
          <Link href={importantQuestionsHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Important questions<span className="sr-only"> for {full}</span>
          </Link>
        </li>
        <li>
          <Link href={studyPlanHref(m.subjectId, m.moduleId)} className="text-primary underline-offset-4 hover:underline">
            Study plan<span className="sr-only"> for {full}</span>
          </Link>
        </li>
      </ul>
    </li>
  );
}
