import Link from "next/link";
import { ArrowRight, Bot } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { assistantHref } from "@/lib/navigation/academic-context";

/** Compact entry point to /assistant from Performance, Readiness, Study Plan and Exam Prep. Navigation only; carries validated context. */
export function AssistantLinkCard({
  title = "Ask the assistant",
  description = "Get an explanation of your numbers and a plain-language plan for what to do next.",
  cta = "Ask Assistant",
  subjectId = null,
  moduleId = null,
}: {
  title?: string;
  description?: string;
  cta?: string;
  subjectId?: string | null;
  moduleId?: string | null;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
            <Bot className="text-muted-foreground size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">{title}</h2>
            <p className="text-muted-foreground text-sm">{description}</p>
          </div>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href={assistantHref(subjectId, moduleId)} data-assistant-link>
            {cta}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
