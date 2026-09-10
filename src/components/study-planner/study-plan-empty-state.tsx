import Link from "next/link";
import { Compass } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** STATE 1 — no quiz attempts, no answers, no saved answers. */
export function StudyPlanEmptyState() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <span className="bg-muted flex size-12 items-center justify-center rounded-full">
          <Compass className="text-muted-foreground size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">Build your study baseline</h2>
          <p className="text-muted-foreground text-sm">Your plan is generated from quiz results and study activity. Start with any of these and come back.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/quiz">Start a quiz</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/important-questions">Browse important questions</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/student-corner">Explore subjects</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** STATE 4 — activity exists but nothing actionable could be generated. */
export function StudyPlanNoTasks() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-medium">Explore your subjects</h2>
          <p className="text-muted-foreground text-sm">There is nothing specific to prioritise right now. Browse your semester&apos;s resources or take a quiz to add data.</p>
        </div>
        <Button asChild className="shrink-0">
          <Link href="/student-corner">Open Student Corner</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
