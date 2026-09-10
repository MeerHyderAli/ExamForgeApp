import Link from "next/link";
import { ArrowRight, Target, Trophy } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import type { ModulePerformance, SubjectPerformance } from "@/features/performance/types";
import { examPrepHref, quizHref } from "@/lib/navigation/academic-context";

import { PerformanceStatusBadge } from "./performance-status-badge";

interface HighlightProps {
  subject: SubjectPerformance | null;
  module: ModulePerformance | null;
}

/** "Focus areas": weakest subject + module from Phase 12A (never invented). */
export function FocusAreas(props: HighlightProps) {
  return (
    <HighlightSection
      id="focus-heading"
      title="Focus areas"
      icon={Target}
      subjectLabel="Needs attention"
      moduleLabel="Module to practise"
      empty="Complete more quizzes to identify areas that need more practice."
      {...props}
    />
  );
}

/** "Your strongest areas": strongest subject + module from Phase 12A. */
export function StrongestAreas(props: HighlightProps) {
  return (
    <HighlightSection
      id="strongest-heading"
      title="Your strongest areas"
      icon={Trophy}
      subjectLabel="Strongest subject"
      moduleLabel="Strongest module"
      empty="Complete more quizzes to identify your strongest areas."
      {...props}
    />
  );
}

function HighlightSection({
  id,
  title,
  icon: Icon,
  subjectLabel,
  moduleLabel,
  empty,
  subject,
  module,
}: HighlightProps & { id: string; title: string; icon: typeof Target; subjectLabel: string; moduleLabel: string; empty: string }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <Icon className="text-muted-foreground size-5" aria-hidden="true" />
        {title}
      </h2>
      <Card>
        <CardContent className="p-5">
          {!subject && !module ? (
            <p className="text-muted-foreground text-sm">{empty}</p>
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2">
              {subject ? (
                <Highlight label={subjectLabel} name={subject.subjectName} accuracy={subject.accuracy} status={subject.status} questions={subject.questionsAttempted} href={examPrepHref(subject.subjectId)} cta={`Prepare ${subject.subjectName}`} />
              ) : null}
              {module ? (
                <Highlight
                  label={moduleLabel}
                  name={module.moduleNumber !== null ? `Module ${module.moduleNumber} — ${module.moduleName}` : module.moduleName}
                  detail={module.subjectName}
                  accuracy={module.accuracy}
                  status={module.status}
                  questions={module.questionsAttempted}
                  href={quizHref(module.subjectId, module.moduleId)}
                  cta={`Practice ${module.subjectName} — ${module.moduleNumber !== null ? `Module ${module.moduleNumber}` : module.moduleName}`}
                />
              ) : null}
            </dl>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function Highlight({ label, name, detail, accuracy, status, questions, href, cta }: { label: string; name: string; detail?: string; accuracy: number | null; status: SubjectPerformance["status"]; questions: number; href: string; cta: string }) {
  return (
    <div className="space-y-1">
      <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</dt>
      <dd className="space-y-1">
        <p className="font-medium">{name}</p>
        {detail ? <p className="text-muted-foreground text-xs">{detail}</p> : null}
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold tabular-nums">{accuracy === null ? "—" : `${accuracy}% accuracy`}</span>
          <span className="text-muted-foreground">· {questions} questions</span>
          <PerformanceStatusBadge status={status} />
        </p>
        <Link href={href} className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
          {cta}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </dd>
    </div>
  );
}
