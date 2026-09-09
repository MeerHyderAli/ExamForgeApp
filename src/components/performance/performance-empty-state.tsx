import Link from "next/link";
import { LineChart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Brand-new student: 0 quiz attempts AND 0 generated answers. */
export function PerformanceEmptyState() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <span className="bg-muted flex size-12 items-center justify-center rounded-full">
          <LineChart className="text-muted-foreground size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">Start tracking your progress</h2>
          <p className="text-muted-foreground text-sm">Take quizzes and generate answers to see your performance insights here.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/quiz">Take a quiz</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/student-corner">Explore study resources</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Answers exist but no quiz has been taken: quiz metrics are unavailable. */
export function QuizDataNotice() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-medium">Quiz performance unavailable</h2>
          <p className="text-muted-foreground text-sm">You have study activity, but accuracy is only measured from completed quizzes. Take a quiz to unlock subject and module insights.</p>
        </div>
        <Button asChild className="shrink-0">
          <Link href="/quiz">Take a quiz</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
