import Link from "next/link";
import { ArrowRight, BookOpenCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { examPrepHref } from "@/features/exam-prep/links";

/** Compact entry point to /exam-prep from Performance, Study Plan and Student Corner. Navigation only. */
export function ExamPrepLinkCard({
  title,
  description,
  cta,
  subjectId = null,
  moduleId = null,
}: {
  title: string;
  description: string;
  cta: string;
  /** Phase 17: carry the current (validated) context into /exam-prep. */
  subjectId?: string | null;
  moduleId?: string | null;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
            <BookOpenCheck
              className="text-muted-foreground size-5"
              aria-hidden="true"
            />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">{title}</h2>
            <p className="text-muted-foreground text-sm">{description}</p>
          </div>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href={examPrepHref(subjectId, moduleId)}>
            {cta}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
