import type { ModulePerformance } from "@/features/performance/types";

import { AccuracyBar } from "./accuracy-bar";
import { formatAccuracy, plural } from "./format";
import { PerformanceStatusBadge } from "./performance-status-badge";

export function ModulePerformanceRow({ module: m }: { module: ModulePerformance }) {
  const name = m.moduleNumber !== null ? `Module ${m.moduleNumber} — ${m.moduleName}` : m.moduleName;
  return (
    <li className="space-y-2 py-3">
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
    </li>
  );
}
