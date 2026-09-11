import { AlertCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope (same pattern as Exam Prep / Readiness). */
export function AssistantHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">AI Learning Assistant</h1>
        <p className="text-muted-foreground mt-1">Understand concepts, make sense of your performance and readiness, and decide what to study next — grounded in your own ExamForge data.</p>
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
