import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, ClipboardList, FileQuestion, Gauge, GraduationCap, Library, Search, Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  countLabel,
  filterMySemesterSubjects,
  MY_SEMESTER_FILTERS,
  type MySemesterFilter,
  type MySemesterSubjectSummary,
  type MySemesterSummary,
} from "@/features/my-semester/summary";
import { searchHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";

const FILTER_LABELS: Record<MySemesterFilter, string> = {
  all: "All Subjects",
  notes: "Subjects with Notes",
  pyqs: "Subjects with PYQs",
  "important-questions": "Subjects with Important Questions",
  "study-tasks": "Subjects with Study Tasks",
};

function coverageText(value: number | null, total: number): string {
  if (value === null) return "Unavailable";
  return `${value} / ${total} ${total === 1 ? "subject" : "subjects"}`;
}

function CountPill({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-lg border bg-background/60 px-3 py-2">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium">{value === null ? "—" : value}</dd>
    </div>
  );
}

function CoverageCard({ icon, label, value, total }: { icon: ReactNode; label: string; value: number | null; total: number }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <span className="bg-primary-soft text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">{icon}</span>
        <div className="space-y-1">
          <h3 className="font-medium">{label}</h3>
          <p className="text-muted-foreground text-sm">{coverageText(value, total)}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function performanceCopy(subject: MySemesterSubjectSummary): string {
  if (!subject.performance) return "Complete a quiz to see performance information here.";
  const accuracy = subject.performance.accuracy === null ? "accuracy unavailable" : `${subject.performance.accuracy}% accuracy`;
  return `${subject.performance.attemptedQuizzes} completed ${subject.performance.attemptedQuizzes === 1 ? "quiz" : "quizzes"} · ${accuracy}`;
}

function readinessCopy(subject: MySemesterSubjectSummary): string | null {
  if (!subject.readiness) return null;
  return subject.readiness.label;
}

function studyPlanCopy(subject: MySemesterSubjectSummary): string {
  if (!subject.studyPlan.available) return "Study Plan status unavailable.";
  if ((subject.studyPlan.count ?? 0) === 0) return "No Study Plan tasks are currently assigned.";
  const completed = subject.studyPlan.completedToday ?? 0;
  const base = `${countLabel(subject.studyPlan.count, "task")} · ${completed} done today`;
  return subject.studyPlan.nextTaskTitle ? `${base} · Next: ${subject.studyPlan.nextTaskTitle}` : base;
}

function SubjectCard({ subject }: { subject: MySemesterSubjectSummary }) {
  const readiness = readinessCopy(subject);
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold">{subject.subject.name}</h2>
              {subject.subject.code ? <p className="text-muted-foreground text-sm">{subject.subject.code}</p> : null}
            </div>
            {subject.subject.credits !== null ? <Badge variant="outline">{subject.subject.credits} credits</Badge> : null}
          </div>
          <p className="text-muted-foreground text-sm">{subject.activeModuleCount} active {subject.activeModuleCount === 1 ? "module" : "modules"}</p>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-sm" aria-label={`Resource availability for ${subject.subject.name}`}>
          <CountPill label="Notes" value={subject.notes.count} />
          <CountPill label="PYQs" value={subject.pyqs.count} />
          <CountPill label="Important Questions" value={subject.importantQuestions.count} />
          <CountPill label="Answers" value={subject.answers.count} />
        </dl>

        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground flex gap-2">
            <ClipboardList className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{studyPlanCopy(subject)}</span>
          </p>
          <p className="text-muted-foreground flex gap-2">
            <BarChart3 className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{performanceCopy(subject)}</span>
          </p>
          {readiness ? (
            <p className="text-muted-foreground flex gap-2">
              <Gauge className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Readiness: <span className="text-foreground font-medium">{readiness}</span></span>
            </p>
          ) : null}
        </div>

        <Button asChild className="mt-auto w-full justify-between">
          <Link href={subject.href} aria-label={`Open subject hub for ${subject.subject.name}`}>
            Open Subject
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function MySemesterDashboard({ summary, filter }: { summary: MySemesterSummary; filter: MySemesterFilter }) {
  const visibleSubjects = filterMySemesterSubjects(summary.subjects, filter);
  const hasAnyResources = summary.subjects.some((subject) =>
    [subject.notes.count, subject.pyqs.count, subject.importantQuestions.count, subject.answers.count].some((count) => (count ?? 0) > 0)
  );

  return (
    <div className="page-container space-y-8">
      <header className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="bg-primary-soft text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
              <GraduationCap aria-hidden />
            </span>
            <div className="min-w-0 space-y-2">
              <p className="text-muted-foreground text-sm">Academic dashboard</p>
              <h1 className="text-page-title">My Semester</h1>
              <div className="flex flex-wrap gap-2" aria-label="Your academic scope">
                {summary.academic.schemeName ? <Badge variant="secondary">Scheme: {summary.academic.schemeName}</Badge> : null}
                {summary.academic.branchName ? <Badge variant="secondary">Branch: {summary.academic.branchName}</Badge> : null}
                {summary.academic.semesterNumber ? <Badge variant="secondary">Semester {summary.academic.semesterNumber}</Badge> : null}
              </div>
            </div>
          </div>
          <Button asChild variant="secondary" className="w-full sm:w-auto">
            <Link href={searchHref()}>
              <Search className="size-4" aria-hidden />
              Search your semester
            </Link>
          </Button>
        </div>
      </header>

      <section aria-labelledby="semester-summary-heading" className="grid gap-4 lg:grid-cols-[1.1fr_1.9fr]">
        <Card>
          <CardHeader>
            <CardTitle id="semester-summary-heading">Semester summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-3xl font-semibold">{countLabel(summary.totals.subjectCount, "subject")}</p>
            <p className="text-muted-foreground text-sm">Active subjects are loaded from your profile’s canonical scheme, branch and semester.</p>
          </CardContent>
        </Card>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Resource coverage by subject">
          <CoverageCard icon={<BookOpen className="size-4" aria-hidden />} label="Notes" value={summary.totals.subjectsWithNotes} total={summary.totals.subjectCount} />
          <CoverageCard icon={<FileQuestion className="size-4" aria-hidden />} label="PYQs" value={summary.totals.subjectsWithPyqs} total={summary.totals.subjectCount} />
          <CoverageCard icon={<Star className="size-4" aria-hidden />} label="Important Questions" value={summary.totals.subjectsWithImportantQuestions} total={summary.totals.subjectCount} />
          <CoverageCard icon={<Library className="size-4" aria-hidden />} label="Answers" value={summary.totals.subjectsWithAnswers} total={summary.totals.subjectCount} />
          <CoverageCard icon={<ClipboardList className="size-4" aria-hidden />} label="Study Tasks" value={summary.totals.subjectsWithStudyTasks} total={summary.totals.subjectCount} />
        </div>
      </section>

      <section aria-labelledby="subject-filter-heading" className="space-y-3">
        <h2 id="subject-filter-heading" className="text-section-title">Subjects</h2>
        <div className="flex flex-wrap gap-2" aria-label="Filter subjects">
          {MY_SEMESTER_FILTERS.map((option) => (
            <Button asChild key={option} size="sm" variant={option === filter ? "default" : "outline"}>
              <Link href={option === "all" ? "/my-semester" : `/my-semester?filter=${option}`} aria-current={option === filter ? "page" : undefined}>
                {FILTER_LABELS[option]}
              </Link>
            </Button>
          ))}
        </div>
      </section>

      {summary.subjects.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <h2 className="font-medium">No active subjects</h2>
            <p className="text-muted-foreground mt-1 text-sm">No active subjects are currently available for your semester.</p>
          </CardContent>
        </Card>
      ) : !hasAnyResources ? (
        <Card>
          <CardContent className="p-6">
            <h2 className="font-medium">No published resources yet</h2>
            <p className="text-muted-foreground mt-1 text-sm">Your subjects are available, but no published academic resources are currently available.</p>
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="subject-list-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="subject-list-heading" className="sr-only">Subject list</h2>
          <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
            {visibleSubjects.length === summary.subjects.length
              ? `${summary.subjects.length} ${summary.subjects.length === 1 ? "subject" : "subjects"}`
              : `${visibleSubjects.length} of ${summary.subjects.length} subjects`}
          </p>
        </div>
        {visibleSubjects.length === 0 ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="font-medium">No subjects match this filter</h2>
              <p className="text-muted-foreground mt-1 text-sm">Try All Subjects to see the full semester list.</p>
            </CardContent>
          </Card>
        ) : (
          <ul className={cn("grid gap-4", visibleSubjects.length === 1 ? "md:grid-cols-1" : "md:grid-cols-2 xl:grid-cols-3")}>
            {visibleSubjects.map((subject) => (
              <li key={subject.subject.id}>
                <SubjectCard subject={subject} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
