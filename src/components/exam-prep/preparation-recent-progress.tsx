import Link from "next/link";
import { ArrowRight, History } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { RecentProgressSummary } from "@/features/study-progress/core";
import { formatRelative } from "@/lib/format";

/** Phase 16: concise recent-progress card for the workspace (full history lives on /progress). */
export function PreparationRecentProgress({ summary, subjectName, now }: { summary: RecentProgressSummary; subjectName: string | null; now: Date }) {
  return (
    <section aria-labelledby="exam-prep-progress-heading" data-exam-prep-section="recent-progress" className="space-y-3">
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="bg-slate-500/10 text-slate-600 dark:text-slate-400 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <History className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 id="exam-prep-progress-heading" className="text-lg font-semibold tracking-tight">
                Recent progress{subjectName ? ` in ${subjectName}` : ""}
              </h2>
              {summary.items.length === 0 ? (
                <p className="text-muted-foreground text-sm">No completed quizzes, exams or study tasks {subjectName ? "for this subject " : ""}in the last 30 days.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {summary.items.map((it) => (
                    <li key={it.id} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{it.title}</span>
                      {it.score ? (
                        <span className="text-muted-foreground tabular-nums">
                          {it.score.score}/{it.score.total}
                        </span>
                      ) : null}
                      <span className="text-muted-foreground">
                        · <time dateTime={it.at}>{formatRelative(it.at, now)}</time>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {summary.continueStudying ? (
              <Button asChild>
                <Link href={summary.continueStudying.href}>
                  {summary.continueStudying.cta}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href="/progress">View all progress</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
