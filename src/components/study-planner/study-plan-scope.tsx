import Link from "next/link";

import type { ExamPrepSubjectOption } from "@/features/exam-prep/types";
import { studyPlanHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

/**
 * Phase 17 scope selector for /study-plan: "All subjects" + one link per
 * subject, then (when a subject is chosen) "All modules" + one per module.
 * URL is the state (server-rendered links, `aria-current` + visible text for
 * the selected item — never colour alone). Same pattern as the Exam Prep
 * selectors; options come from the student's own subject tree.
 */
export function StudyPlanScope({
  subjects,
  subjectId,
  moduleId,
}: {
  subjects: readonly ExamPrepSubjectOption[];
  subjectId: string | null;
  moduleId: string | null;
}) {
  if (subjects.length === 0) return null;
  const subject = subjects.find((s) => s.id === subjectId) ?? null;
  const pill = (href: string, label: string, active: boolean, key: string, kind: "subject" | "module") => (
    <li key={key}>
      <Link
        href={href}
        aria-current={active ? "true" : undefined}
        data-scope-option={kind}
        data-scope-selected={active ? "true" : "false"}
        className={cn(
          "inline-flex min-h-9 items-center rounded-full border px-3 py-1.5 text-sm transition-colors outline-none",
          "hover:bg-accent/60 focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          active ? "border-primary bg-primary text-primary-foreground hover:bg-primary" : "bg-card",
        )}
      >
        {label}
        {active ? <span className="sr-only"> (selected)</span> : null}
      </Link>
    </li>
  );
  return (
    <nav aria-labelledby="study-plan-scope-heading" className="space-y-3" data-study-plan-scope={moduleId ? "module" : subjectId ? "subject" : "all"}>
      <h2 id="study-plan-scope-heading" className="text-lg font-semibold tracking-tight">
        Plan scope
      </h2>
      <p className="text-muted-foreground text-sm">
        {subject
          ? `Showing tasks for ${subject.name}${moduleId ? ` · ${moduleLabel(subject, moduleId)}` : ""}. Task completion is shared with the full plan.`
          : "Showing your full plan. Narrow it to one subject or module."}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Subject">
        {pill(studyPlanHref(), "All subjects", subjectId === null, "all-subjects", "subject")}
        {subjects.map((s) => pill(studyPlanHref(s.id), s.code ? `${s.code} · ${s.name}` : s.name, s.id === subjectId, s.id, "subject"))}
      </ul>
      {subject && subject.modules.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={`Module of ${subject.name}`}>
          {pill(studyPlanHref(subject.id), "All modules", moduleId === null, "all-modules", "module")}
          {subject.modules.map((m) => pill(studyPlanHref(subject.id, m.id), `Module ${m.number} — ${m.name}`, m.id === moduleId, m.id, "module"))}
        </ul>
      ) : null}
    </nav>
  );
}

function moduleLabel(subject: ExamPrepSubjectOption, moduleId: string): string {
  const m = subject.modules.find((x) => x.id === moduleId);
  return m ? `Module ${m.number} — ${m.name}` : "Module";
}
