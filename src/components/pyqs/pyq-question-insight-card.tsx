import Link from "next/link";
import { ListChecks } from "lucide-react";

import type { PyqQuestionInsight } from "@/features/pyqs/analytics-server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PyqQuestionInsightCard({
  title = "Structured PYQ Question Insights",
  description = "Verified extracted questions from published PYQ papers only. Counts are deterministic and source-grounded.",
  insight,
  href = "/pyqs",
  compact = false,
}: {
  title?: string;
  description?: string;
  insight: PyqQuestionInsight | null;
  href?: string;
  compact?: boolean;
}) {
  if (!insight || insight.verifiedQuestionCount === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
              <ListChecks className="size-5" aria-hidden />
            </span>
            <div className="space-y-1">
              <h2 className="font-medium">{title}</h2>
              <p className="text-muted-foreground text-sm">Structured PYQ question data is unavailable until admins extract and verify questions for matching published papers.</p>
            </div>
          </div>
          <Button asChild variant="outline" className="shrink-0"><Link href={href}>Open PYQs</Link></Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ListChecks aria-hidden className="size-5" /> {title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label="Verified extracted questions" value={insight.verifiedQuestionCount} />
          <Metric label="Distinct normalized texts" value={insight.distinctNormalizedQuestionCount} />
          <Metric label="Repeated normalized texts" value={insight.repeatedNormalizedQuestionCount} />
        </div>
        {insight.repeatedQuestions.length > 0 && !compact ? (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Exact normalized repetitions</h3>
            <ul className="space-y-2">
              {insight.repeatedQuestions.map((row) => (
                <li key={row.sourceTextHash} className="rounded-lg border p-3 text-sm">
                  <p className="text-muted-foreground">Same normalized question text found in {row.occurrenceCount} stored papers.</p>
                  <p className="mt-1 line-clamp-2">{row.textPreview}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge variant="muted">No semantic similarity · no predictions</Badge>
          <Button asChild variant="outline"><Link href={href}>Open PYQs</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
