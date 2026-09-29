import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  ClipboardList,
  FileQuestion,
  GraduationCap,
  Library,
  Search,
  Star,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildSubjectHubHref, resourceCountText, type SubjectResourceSummary } from "@/features/subjects/resource-summary";
import { searchHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

interface SubjectResourceHubProps {
  summary: SubjectResourceSummary;
  hasPremiumResources: boolean;
}

const cardIconClass = "bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg";

function formatModule(summary: SubjectResourceSummary): string {
  if (!summary.module) return "All modules";
  const n = summary.module.number ? `Module ${summary.module.number}` : "Module";
  return `${n} — ${summary.module.name}`;
}

function scopeText(summary: SubjectResourceSummary, supportsModule: boolean): string {
  if (!summary.module) return "Subject-level";
  return supportsModule ? "Module-scoped" : "Subject-level; this domain is not module-scoped.";
}

function ResourceCard({
  title,
  description,
  detail,
  href,
  cta,
  icon,
  unavailable = false,
}: {
  title: string;
  description: string;
  detail: string;
  href: string;
  cta: string;
  icon: ReactNode;
  unavailable?: boolean;
}) {
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className={cardIconClass}>{icon}</span>
          <div className="min-w-0 space-y-1">
            <h2 className="font-medium">{title}</h2>
            <p className="text-muted-foreground text-sm">{description}</p>
          </div>
        </div>
        <p className={cn("text-sm", unavailable ? "text-muted-foreground" : "text-foreground font-medium")} role="status">
          {detail}
        </p>
        <Button asChild variant="outline" className="mt-auto w-full justify-between">
          <Link href={href} aria-label={`${cta}: ${title}`}>
            {cta}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function SubjectResourceHub({ summary, hasPremiumResources }: SubjectResourceHubProps) {
  const subjectLabel = [summary.subject.code, summary.subject.name].filter(Boolean).join(" — ") || summary.subject.name;
  const notesUnavailable = summary.notes.status === "unavailable";
  const pyqsUnavailable = summary.pyqs.status === "unavailable";
  const iqUnavailable = summary.importantQuestions.status === "unavailable";
  const answersUnavailable = summary.answers.status === "unavailable";
  const studyUnavailable = summary.studyPlan.status === "unavailable";

  return (
    <div className="page-container space-y-8">
      <header className="space-y-5">
        <div className="flex items-start gap-4">
          <span className="bg-primary-soft text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
            <GraduationCap aria-hidden />
          </span>
          <div className="min-w-0 space-y-2">
            <p className="text-muted-foreground text-sm">Academic Resource Overview</p>
            <div>
              <h1 className="text-page-title">{summary.subject.name}</h1>
              {summary.subject.code ? <p className="text-muted-foreground mt-1 text-lg">{summary.subject.code}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2" aria-label="Academic context">
              {summary.academic.branchName ? <Badge variant="secondary">{summary.academic.branchName}</Badge> : null}
              {summary.academic.semesterNumber ? <Badge variant="secondary">Semester {summary.academic.semesterNumber}</Badge> : null}
              {summary.academic.schemeName ? <Badge variant="secondary">{summary.academic.schemeName}</Badge> : null}
              {summary.subject.credits !== null ? <Badge variant="outline">{summary.subject.credits} credits</Badge> : null}
            </div>
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Module context</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-muted-foreground text-sm">
              Current scope: <span className="text-foreground font-medium">{formatModule(summary)}</span>. Module filters are applied only in domains that already support modules.
            </p>
            <div className="flex flex-wrap gap-2" aria-label={`Modules for ${summary.subject.name}`}>
              <Button asChild size="sm" variant={!summary.module ? "default" : "outline"}>
                <Link href={buildSubjectHubHref(summary.subject.id)}>All modules</Link>
              </Button>
              {summary.subject.modules.map((module) => (
                <Button asChild key={module.id} size="sm" variant={summary.module?.id === module.id ? "default" : "outline"}>
                  <Link href={buildSubjectHubHref(summary.subject.id, module.id)}>
                    {module.number ? `Module ${module.number}` : "Module"}
                  </Link>
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="secondary">
                <Link href={searchHref(summary.subject.id, summary.module?.id ?? null)}>
                  <Search className="size-4" aria-hidden />
                  Search this subject
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </header>

      <section className="space-y-3" aria-labelledby="subject-resources-heading">
        <div>
          <h2 id="subject-resources-heading" className="text-xl font-semibold">Resources for {subjectLabel}</h2>
          <p className="text-muted-foreground text-sm">Counts are scoped through the existing student-visible domains. Admin-only metadata and storage paths are never included.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <ResourceCard
            title="Student Corner resources"
            description={`${scopeText(summary, true)} notes, syllabi and resources visible with your current access.`}
            detail={resourceCountText("notes", summary.notes)}
            href={summary.links.notes}
            cta="View Notes"
            icon={<BookOpen className="size-5" aria-hidden />}
            unavailable={notesUnavailable}
          />
          <ResourceCard
            title="Previous Year Question Papers"
            description={scopeText(summary, false)}
            detail={resourceCountText("pyqs", summary.pyqs)}
            href={summary.links.pyqs}
            cta="Browse PYQs"
            icon={<FileQuestion className="size-5" aria-hidden />}
            unavailable={pyqsUnavailable}
          />
          <ResourceCard
            title="Important Questions"
            description={`${scopeText(summary, true)} published questions.`}
            detail={resourceCountText("importantQuestions", summary.importantQuestions)}
            href={summary.links.importantQuestions}
            cta="Open Important Questions"
            icon={<Star className="size-5" aria-hidden />}
            unavailable={iqUnavailable}
          />
          <ResourceCard
            title="Answers"
            description={`${scopeText(summary, true)} answer-library history owned by you.`}
            detail={resourceCountText("answers", summary.answers)}
            href={summary.links.answers}
            cta="Open Answers"
            icon={<Library className="size-5" aria-hidden />}
            unavailable={answersUnavailable}
          />
          <ResourceCard
            title="Exam Preparation"
            description="Use the existing Exam Prep workspace for performance context, resources, PYQs and next actions."
            detail="Ready for this validated subject context."
            href={summary.links.examPrep}
            cta="Open Exam Prep"
            icon={<BookOpenCheck className="size-5" aria-hidden />}
          />
          <ResourceCard
            title="Study Plan"
            description={`${scopeText(summary, true)} tasks from your existing deterministic planner.`}
            detail={summary.studyPlan.nextTaskTitle && summary.studyPlan.count
              ? `${resourceCountText("studyPlan", summary.studyPlan)} · Next: ${summary.studyPlan.nextTaskTitle}`
              : resourceCountText("studyPlan", summary.studyPlan)}
            href={summary.links.studyPlan}
            cta="Continue Studying"
            icon={<ClipboardList className="size-5" aria-hidden />}
            unavailable={studyUnavailable}
          />
        </div>
      </section>

      {!hasPremiumResources ? (
        <Card>
          <CardContent className="space-y-2 p-5">
            <h2 className="font-medium">Premium resources</h2>
            <p className="text-muted-foreground text-sm">
              Student Corner counts include only resources visible with your current entitlement. Existing Plus-gated resources remain protected by the current entitlement system.
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
