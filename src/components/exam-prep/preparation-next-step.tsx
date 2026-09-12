import Link from "next/link";
import { ArrowRight, Flag } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PriorityBadge } from "@/components/study-planner/priority-badge";
import type { ExamPrepNextStep } from "@/features/exam-prep/types";

const SOURCE_LABEL: Record<ExamPrepNextStep["source"], string> = {
  planner: "From your study plan",
  module_weakness: "Based on your quiz results",
  important_questions: "Suggested",
  study_material: "Suggested",
  quiz: "Suggested",
  explore: "Get started",
};

/** F. Next step — one deterministic action. */
export function PreparationNextStep({ step }: { step: ExamPrepNextStep }) {
  return (
    <section
      aria-labelledby="exam-prep-next-heading"
      data-exam-prep-section="next-step"
      data-next-step-source={step.source}
    >
      <Card className="border-primary/40">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
              <Flag className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide uppercase">
                Next step
                <span aria-hidden="true">·</span>
                <span className="normal-case">{SOURCE_LABEL[step.source]}</span>
                {step.priority ? (
                  <PriorityBadge priority={step.priority} />
                ) : null}
              </p>
              <h2 id="exam-prep-next-heading" className="text-lg font-semibold">
                {step.title}
              </h2>
              <p className="text-muted-foreground text-sm">{step.reason}</p>
            </div>
          </div>
          <Button asChild className="shrink-0">
            <Link href={step.href}>
              {step.cta}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
