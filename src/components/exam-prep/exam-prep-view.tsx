import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ExamPrepWorkspace } from "@/features/exam-prep/types";
import type { AcademicNames } from "@/features/student-corner/filters";

import { ExamPrepNoSubjects } from "./exam-prep-empty-state";
import { ModuleSelector } from "./module-selector";
import { PreparationImportantQuestions } from "./preparation-important-questions";
import { PreparationNextStep } from "./preparation-next-step";
import { PreparationOverview } from "./preparation-overview";
import { PreparationPractice } from "./preparation-practice";
import { PreparationProgress } from "./preparation-progress";
import { PreparationResources } from "./preparation-resources";
import { SubjectSelector } from "./subject-selector";

const DEGRADED_LABEL = {
  resources: "study materials",
  importantQuestions: "important questions",
  performance: "performance data",
} as const;

/**
 * Server composition of the workspace. Selection UI = links (URL state);
 * the only client component is the reused Student Corner resource card.
 */
export function ExamPrepView({
  workspace: w,
}: {
  workspace: ExamPrepWorkspace;
}) {
  if (w.subjects.length === 0) return <ExamPrepNoSubjects />;
  // Same lookup shape the Student Corner card expects, built from the workspace DTO.
  const names: AcademicNames = { subjects: new Map(), modules: new Map() };
  for (const s of w.subjects) {
    names.subjects.set(s.id, s.name);
    for (const m of s.modules)
      names.modules.set(m.id, { name: m.name, number: m.number });
  }
  const sel = w.selection;
  return (
    <div
      className="space-y-8"
      data-exam-prep-selection={
        sel.module ? "module" : sel.subject ? "subject" : "none"
      }
    >
      {w.degraded.length > 0 ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription>
            Some parts of this workspace couldn&apos;t be loaded (
            {w.degraded.map((d) => DEGRADED_LABEL[d]).join(", ")}). Everything
            else is up to date.
          </AlertDescription>
        </Alert>
      ) : null}
      <SubjectSelector
        subjects={w.subjects}
        selectedId={sel.subject?.id ?? null}
      />
      {sel.subject ? (
        <ModuleSelector
          subject={sel.subject}
          selectedModuleId={sel.module?.id ?? null}
        />
      ) : null}
      {w.overview ? <PreparationOverview overview={w.overview} /> : null}
      <PreparationNextStep step={w.nextStep} />
      {sel.subject ? (
        <>
          <PreparationResources
            resources={w.resources}
            selection={sel}
            names={names}
          />
          <PreparationImportantQuestions
            iq={w.importantQuestions}
            selection={sel}
          />
          <PreparationPractice selection={sel} saved={w.savedAnswers} />
          <PreparationProgress performance={w.performance} selection={sel} />
        </>
      ) : (
        <section
          aria-labelledby="exam-prep-quick-heading"
          className="space-y-3"
        >
          <h2
            id="exam-prep-quick-heading"
            className="text-lg font-semibold tracking-tight"
          >
            Or jump straight in
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {w.quickActions.map((a) => (
              <li key={a.id}>
                <Link
                  href={a.href}
                  className="bg-card hover:bg-accent/60 focus-visible:ring-ring/50 flex h-full flex-col gap-1 rounded-xl border p-4 outline-none focus-visible:ring-[3px]"
                >
                  <span className="font-medium">{a.label}</span>
                  <span className="text-muted-foreground text-sm">
                    {a.description}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
