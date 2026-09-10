import { AlertCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope (same pattern as Exam Prep / Study Plan). */
export function ReadinessHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Exam Readiness</h1>
        <p className="text-muted-foreground mt-1">See where you stand before your exams — and what to revise first. Based on your completed quizzes, module coverage and recent trend.</p>
      </div>
      {academic && (academic.scheme || academic.branch || academic.semester) ? (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {academic.scheme ? <Badge variant="secondary">{academic.scheme.name}</Badge> : null}
          {academic.branch ? (
            <>
              {academic.scheme ? <span aria-hidden="true">·</span> : null}
              <span className="text-foreground font-medium">{academic.branch.name}</span>
            </>
          ) : null}
          {academic.semester ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Semester {academic.semester.number}</span>
            </>
          ) : null}
        </p>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <AlertCircle className="size-4" aria-hidden="true" />
          Your academic details are unavailable right now.
        </p>
      )}
    </header>
  );
}
