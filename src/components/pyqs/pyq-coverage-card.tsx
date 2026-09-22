import Link from "next/link";
import { FileQuestion, Info } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  pyqCoverageStatusDescription,
  pyqCoverageStatusLabel,
  type PyqCoverageInsight,
} from "@/features/pyqs/analytics";

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function TopList({ title, items, empty }: { title: string; items: { value: string; label: string; count: number }[]; empty: string }) {
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{title}</p>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {items.slice(0, 8).map((item) => (
            <Badge key={`${title}-${item.value}`} variant="secondary">{item.label} · {item.count}</Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export function PyqCoverageCard({
  title = "PYQ Coverage",
  description = "Factual coverage from published PYQs stored in ExamForge. This is not a prediction.",
  insight,
  href,
  cta = "View PYQs",
  emptyMessage = "No published PYQs are currently available for this scope.",
  showSubjectBreakdown = false,
}: {
  title?: string;
  description?: string;
  insight: PyqCoverageInsight;
  href?: string | null;
  cta?: string;
  emptyMessage?: string;
  showSubjectBreakdown?: boolean;
}) {
  const hasPapers = insight.totalPublishedPapers > 0;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg" aria-hidden>
              <FileQuestion className="size-5" />
            </span>
            <div className="space-y-1">
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
          </div>
          <Badge variant={hasPapers ? "success" : "muted"}>PYQ coverage: {pyqCoverageStatusLabel(insight.coverageStatus)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {hasPapers ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">{insight.totalPublishedPapers}</p>
                <p className="text-muted-foreground text-sm">published papers</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">{insight.yearRangeLabel}</p>
                <p className="text-muted-foreground text-sm">stored year range</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">{insight.sessionCount}</p>
                <p className="text-muted-foreground text-sm">{plural(insight.sessionCount, "session")}</p>
              </div>
            </div>
            <p className="text-muted-foreground text-sm">{pyqCoverageStatusDescription(insight.coverageStatus)}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="secondary">{insight.classifiedPapers} classified</Badge>
              <Badge variant="secondary">{insight.unclassifiedPapers} unclassified</Badge>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {showSubjectBreakdown ? <TopList title="Branch coverage" items={insight.branches} empty="No branch distribution is available." /> : null}
              <TopList title="Available years" items={insight.years} empty="No year distribution is available." />
              <TopList title="Available sessions" items={insight.sessions} empty="No session distribution is available." />
              <TopList title="Classified semesters" items={insight.semesters} empty="No semester-classified PYQs are stored." />
              {showSubjectBreakdown ? <TopList title="Classified subjects" items={insight.subjects} empty="No subject-classified PYQs are stored." /> : null}
            </div>
            {insight.yearSessions.length > 0 ? (
              <div className="space-y-2">
                <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Year / session distribution</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {insight.yearSessions.slice(0, 12).map((item) => (
                    <div key={item.value} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                      <span>{item.year} · {item.sessionLabel}</span>
                      <span className="text-muted-foreground">{plural(item.count, "paper")}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex gap-3 rounded-lg border p-4">
            <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="text-muted-foreground text-sm">{emptyMessage}</p>
          </div>
        )}

        <div className="text-muted-foreground space-y-1 rounded-lg border p-3 text-xs">
          <p>{insight.moduleCoverageMessage}</p>
          <p>{insight.repeatedQuestionAnalysisMessage}</p>
        </div>

        {href ? <Button asChild variant="outline"><Link href={href}>{cta}</Link></Button> : null}
      </CardContent>
    </Card>
  );
}
