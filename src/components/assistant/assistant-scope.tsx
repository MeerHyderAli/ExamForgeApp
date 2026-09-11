import Link from "next/link";

import type { AssistantSelection, AssistantSubjectOption } from "@/features/assistant/types";
import { assistantHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

/**
 * URL-driven context picker (server-rendered links, same pattern as Exam
 * Prep / Readiness). Choosing a subject or module changes `?subject=&module=`;
 * the page re-renders with the validated selection. `aria-current` + a
 * visible "(selected)" mark the active option — never colour alone.
 */
export function AssistantScope({ subjects, selection }: { subjects: readonly AssistantSubjectOption[]; selection: AssistantSelection }) {
  if (subjects.length === 0) return null;
  const chip = (href: string, active: boolean, label: string, key: string) => (
    <li key={key}>
      <Link
        href={href}
        aria-current={active ? "true" : undefined}
        data-scope-option={active ? "selected" : "idle"}
        className={cn(
          "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors outline-none",
          "hover:bg-accent/60 focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          active ? "border-primary bg-primary/5 font-medium" : "bg-card"
        )}
      >
        {label}
        {active ? <span className="sr-only"> (selected)</span> : null}
      </Link>
    </li>
  );
  return (
    <nav aria-labelledby="assistant-scope-heading" className="space-y-3" data-assistant-scope>
      <h2 id="assistant-scope-heading" className="text-sm font-semibold">
        Context
      </h2>
      <ul className="flex flex-wrap gap-2" aria-label="Subject">
        {chip(assistantHref(), selection.subject === null, "General", "all")}
        {subjects.map((s) => chip(assistantHref(s.id), selection.subject?.id === s.id, s.name, s.id))}
      </ul>
      {selection.subject ? (
        <ul className="flex flex-wrap gap-2" aria-label={`Module of ${selection.subject.name}`}>
          {chip(assistantHref(selection.subject.id), selection.module === null, "Whole subject", "subject")}
          {selection.subject.modules.map((m) => chip(assistantHref(selection.subject!.id, m.id), selection.module?.id === m.id, `Module ${m.number}`, m.id))}
        </ul>
      ) : null}
      <p className="text-muted-foreground text-xs">
        {selection.module
          ? `Asking about ${selection.subject!.name} — Module ${selection.module.number}: ${selection.module.name}.`
          : selection.subject
            ? `Asking about ${selection.subject.name}${selection.subject.code ? ` (${selection.subject.code})` : ""}.`
            : "Asking in general. Pick a subject to get answers grounded in your performance, readiness and study plan."}
      </p>
    </nav>
  );
}
