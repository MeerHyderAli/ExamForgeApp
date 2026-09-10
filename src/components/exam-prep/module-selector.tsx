import Link from "next/link";

import { examPrepHref } from "@/features/exam-prep/links";
import type { ExamPrepSubjectOption } from "@/features/exam-prep/types";
import { cn } from "@/lib/utils";

/** "All Modules" + one link per module of the selected subject; URL is the state. */
export function ModuleSelector({
  subject,
  selectedModuleId,
}: {
  subject: ExamPrepSubjectOption;
  selectedModuleId: string | null;
}) {
  const item = (href: string, label: string, active: boolean, key: string) => (
    <li key={key}>
      <Link
        href={href}
        aria-current={active ? "true" : undefined}
        data-module-option={active ? "selected" : "idle"}
        className={cn(
          "inline-flex min-h-9 items-center rounded-full border px-3 py-1.5 text-sm transition-colors outline-none",
          "hover:bg-accent/60 focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          active
            ? "border-primary bg-primary text-primary-foreground hover:bg-primary"
            : "bg-card",
        )}
      >
        {label}
        {active ? <span className="sr-only"> (selected)</span> : null}
      </Link>
    </li>
  );
  return (
    <nav aria-labelledby="exam-prep-module-heading" className="space-y-3">
      <h2
        id="exam-prep-module-heading"
        className="text-lg font-semibold tracking-tight"
      >
        Choose a module
      </h2>
      {subject.modules.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No modules are listed for this subject yet — subject-level resources
          are shown below.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {item(
            examPrepHref(subject.id),
            "All Modules",
            selectedModuleId === null,
            "all",
          )}
          {subject.modules.map((m) =>
            item(
              examPrepHref(subject.id, m.id),
              `Module ${m.number} — ${m.name}`,
              m.id === selectedModuleId,
              m.id,
            ),
          )}
        </ul>
      )}
    </nav>
  );
}
