import Link from "next/link";

import { examPrepHref } from "@/features/exam-prep/links";
import type { ExamPrepSubjectOption } from "@/features/exam-prep/types";
import { cn } from "@/lib/utils";

/**
 * URL-driven subject choice: plain links (server-rendered), the selected
 * one carries `aria-current="true"` and a visible "Selected" label.
 */
export function SubjectSelector({
  subjects,
  selectedId,
}: {
  subjects: readonly ExamPrepSubjectOption[];
  selectedId: string | null;
}) {
  return (
    <nav aria-labelledby="exam-prep-subject-heading" className="space-y-3">
      <h2
        id="exam-prep-subject-heading"
        className="text-lg font-semibold tracking-tight"
      >
        Choose a subject
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {subjects.map((s) => {
          const active = s.id === selectedId;
          return (
            <li key={s.id}>
              <Link
                href={examPrepHref(s.id)}
                aria-current={active ? "true" : undefined}
                data-subject-option={active ? "selected" : "idle"}
                className={cn(
                  "flex h-full flex-col gap-1 rounded-xl border p-4 transition-colors outline-none",
                  "hover:bg-accent/60 focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                  active ? "border-primary bg-primary/5" : "bg-card",
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{s.name}</span>
                  {active ? (
                    <span className="text-primary shrink-0 text-xs font-medium">
                      Selected
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-xs">
                  {s.code ? `${s.code} · ` : ""}
                  {s.modules.length}{" "}
                  {s.modules.length === 1 ? "module" : "modules"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
