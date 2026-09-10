import Link from "next/link";
import { examPrepHref } from "@/lib/navigation/academic-context";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { SubjectProgress } from "@/features/study-progress/types";
import { formatRelative } from "@/lib/format";

/** Activity-based progress per subject — "modules with activity", never "mastered". */
export function SubjectProgressList({ subjects, now }: { subjects: readonly SubjectProgress[]; now: Date }) {
  return (
    <section aria-labelledby="subjects-heading" className="space-y-3">
      <h2 id="subjects-heading" className="text-lg font-semibold tracking-tight">
        Subject progress
      </h2>
      {subjects.length === 0 ? (
        <p className="text-muted-foreground text-sm">No subjects found for your semester.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {subjects.map((s) => (
            <li key={s.subjectId}>
              <Card className="h-full" data-subject-progress={s.subjectId}>
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div>
                    <h3 className="font-medium">{s.subjectName}</h3>
                    {s.subjectCode ? <p className="text-muted-foreground text-xs">{s.subjectCode}</p> : null}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Modules with activity</dt>
                    <dd className="tabular-nums">
                      {s.modulesWithActivity} / {s.moduleCount}
                    </dd>
                    <dt className="text-muted-foreground">Tasks completed</dt>
                    <dd className="tabular-nums">{s.tasksCompleted}</dd>
                    <dt className="text-muted-foreground">Quizzes completed</dt>
                    <dd className="tabular-nums">{s.quizzesCompleted}</dd>
                    <dt className="text-muted-foreground">Last accuracy</dt>
                    <dd className="tabular-nums">{s.lastAccuracy === null ? "—" : `${s.lastAccuracy}%`}</dd>
                    <dt className="text-muted-foreground">Recent revision</dt>
                    <dd>{s.lastActivityAt ? <time dateTime={s.lastActivityAt}>{formatRelative(s.lastActivityAt, now)}</time> : "No activity yet"}</dd>
                  </dl>
                  <Button asChild variant="outline" size="sm" className="mt-auto self-start">
                    <Link href={examPrepHref(s.subjectId)}>
                      Prepare
                      <span className="sr-only">: {s.subjectName}</span>
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
