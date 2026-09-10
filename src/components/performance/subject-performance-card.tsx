"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { SubjectPerformance } from "@/features/performance/types";
import { examPrepHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

import { AccuracyBar } from "./accuracy-bar";
import { formatAccuracy, plural } from "./format";
import { ModulePerformanceRow } from "./module-performance-row";
import { PerformanceStatusBadge } from "./performance-status-badge";

/**
 * One subject with an expandable module breakdown. The only client
 * interaction on the page; all data is already in the DTO — expanding
 * changes rendering only, no fetches.
 */
export function SubjectPerformanceCard({ subject: s, defaultOpen = false }: { subject: SubjectPerformance; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <Card data-subject-status={s.status}>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h3 className="truncate font-medium">{s.subjectName}</h3>
            {s.subjectCode ? <p className="text-muted-foreground text-xs">{s.subjectCode}</p> : null}
          </div>
          <PerformanceStatusBadge status={s.status} />
        </div>

        <div className="flex items-end justify-between gap-4">
          <div>
            {s.accuracy === null ? (
              <p className="text-lg font-semibold">{s.attempts === 0 ? "Not attempted yet" : "No quiz data"}</p>
            ) : (
              <p className="text-3xl font-semibold tabular-nums">{formatAccuracy(s.accuracy)}</p>
            )}
            <p className="text-muted-foreground text-sm">
              {plural(s.questionsAttempted, "question")} attempted · {plural(s.attempts, "quiz attempt")}
            </p>
          </div>
        </div>
        <AccuracyBar name={s.subjectName} accuracy={s.accuracy} status={s.status} />
        <p className="text-sm">
          <Link href={examPrepHref(s.subjectId)} className="text-primary underline-offset-4 hover:underline">
            View subject<span className="sr-only">: {s.subjectName} in Exam Prep</span>
          </Link>
        </p>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="-ml-2 gap-1"
        >
          <ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
          {open ? "Hide module performance" : "View module performance"}
          <span className="sr-only"> for {s.subjectName}</span>
        </Button>
        <div id={panelId} hidden={!open}>
          {s.modules.length === 0 ? (
            <p className="text-muted-foreground text-sm">No modules listed for this subject.</p>
          ) : (
            <ul className="divide-y border-t">
              {s.modules.map((m) => (
                <ModulePerformanceRow key={m.moduleId} module={m} />
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
