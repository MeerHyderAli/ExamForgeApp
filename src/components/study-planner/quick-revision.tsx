import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { taskHref } from "@/features/study-planner/links";
import type { QuickRevisionItem } from "@/features/study-planner/types";

const LABEL: Record<QuickRevisionItem["action"], string> = {
  review_answers: "Open saved answers",
  view_important_questions: "Open important questions",
  explore_subject: "Open Student Corner",
  practice_quiz: "Start a quiz",
};

/** SECTION C — easy-to-start entries that exist for this student. */
export function QuickRevision({ items }: { items: readonly QuickRevisionItem[] }) {
  return (
    <section aria-labelledby="quick-revision-heading" className="space-y-3">
      <h2 id="quick-revision-heading" className="text-lg font-semibold tracking-tight">
        Quick revision
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((it) => (
          <li key={it.id}>
            <Card className="h-full" data-quick-revision={it.id}>
              <CardContent className="flex h-full flex-col gap-3 p-4">
                <div className="space-y-1">
                  <h3 className="font-medium">{it.title}</h3>
                  <p className="text-muted-foreground text-sm">{it.detail}</p>
                </div>
                <Button asChild variant="ghost" size="sm" className="mt-auto w-fit -ml-2">
                  <Link href={taskHref(it.action, null)}>
                    {LABEL[it.action]}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
