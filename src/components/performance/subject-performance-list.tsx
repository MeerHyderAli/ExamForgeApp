import type { SubjectPerformance } from "@/features/performance/types";

import { SubjectPerformanceCard } from "./subject-performance-card";

/** Subjects in Phase 12A order (academic), never re-sorted here. */
export function SubjectPerformanceList({ subjects }: { subjects: readonly SubjectPerformance[] }) {
  return (
    <section aria-labelledby="subjects-heading" className="space-y-3">
      <h2 id="subjects-heading" className="text-lg font-semibold tracking-tight">
        Subject performance
      </h2>
      {subjects.length === 0 ? (
        <p className="text-muted-foreground text-sm">No subjects are listed for your semester yet.</p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {subjects.map((s) => (
            <li key={s.subjectId}>
              <SubjectPerformanceCard subject={s} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
