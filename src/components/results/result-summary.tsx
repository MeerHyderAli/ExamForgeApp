import Link from "next/link";
import { ArrowRight, Calculator, GraduationCap, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { calculateAcademicSummary, convertCgpaToPercentage, type AcademicSummary, type CalculationResult, type GpaCalculation } from "@/features/results/core";
import type { AcademicResultWithSubjects } from "@/lib/data/academic-results";

import { ResultDeleteButton } from "./result-delete-button";

function gpaText(calculation: CalculationResult<GpaCalculation>): string {
  return calculation.ok ? calculation.value.gpa.toFixed(2) : "Unavailable";
}

function GpaValue({ calculation, label }: { calculation: CalculationResult<GpaCalculation>; label: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{gpaText(calculation)}</p>
      {!calculation.ok ? <p className="text-muted-foreground mt-1 max-w-md text-xs">{calculation.message}</p> : null}
    </div>
  );
}

/** Reusable presentation of the pure, scheme-aware academic summary. */
export function AcademicSummaryCard({ summary, scheme }: { summary: CalculationResult<AcademicSummary>; scheme: AcademicResultWithSubjects["scheme"] }) {
  if (!summary.ok) {
    return (
      <Card variant="soft">
        <CardContent className="py-5">
          <p className="text-sm font-medium">Academic summary unavailable</p>
          <p className="text-muted-foreground mt-1 text-sm">{summary.message}</p>
        </CardContent>
      </Card>
    );
  }

  const cumulative = summary.value.cumulative;
  const percentage = cumulative.ok ? convertCgpaToPercentage(scheme, cumulative.value.gpa) : null;
  return (
    <Card variant="gradient">
      <CardHeader>
        <CardTitle>Academic summary</CardTitle>
        <CardDescription>Credit-weighted from your recorded course grades — not an official VTU grade card.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-3">
        <GpaValue calculation={cumulative} label="Current CGPA" />
        <div>
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">GPA-bearing credits</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{cumulative.ok ? cumulative.value.includedCredits : "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">2022 conversion</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{percentage?.ok ? `${percentage.value.toFixed(2)}%` : "—"}</p>
          <p className="text-muted-foreground mt-1 text-xs">The regulation says this conversion may be used for employment/higher studies.</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function ResultsHistory({ results }: { results: readonly AcademicResultWithSubjects[] }) {
  if (results.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No semester results yet"
        description="Manually add the course grades from a semester grade card. Your academic results stay separate from study activity and quiz performance."
        action={<Button asChild><Link href="/results/new">Add a semester result</Link></Button>}
      />
    );
  }

  const groups = new Map<string, { scheme: AcademicResultWithSubjects["scheme"]; results: AcademicResultWithSubjects[] }>();
  for (const result of results) {
    const group = groups.get(result.scheme_id) ?? { scheme: result.scheme, results: [] };
    group.results.push(result);
    groups.set(result.scheme_id, group);
  }

  return (
    <div className="space-y-6">
      {[...groups.values()].map(({ scheme, results: groupResults }) => {
        const summary = calculateAcademicSummary(
          scheme,
          groupResults.map((result) => ({
            semesterNumber: result.semester_number,
            subjects: result.subjects.map((subject) => ({ courseCode: subject.course_code, courseName: subject.course_name, credits: subject.credits, grade: subject.grade })),
          }))
        );
        return (
          <section key={scheme.id} aria-labelledby={`scheme-${scheme.id}`} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`scheme-${scheme.id}`} className="text-section-title">{scheme.name}</h2>
              <span className="text-muted-foreground text-sm">{groupResults.length} recorded semester{groupResults.length === 1 ? "" : "s"}</span>
            </div>
            <AcademicSummaryCard summary={summary} scheme={scheme} />
            <ul className="grid gap-3">
              {[...groupResults].sort((a, b) => a.semester_number - b.semester_number).map((result) => {
                const sgpa = calculateAcademicSummary(scheme, [{ semesterNumber: result.semester_number, subjects: result.subjects.map((subject) => ({ courseCode: subject.course_code, courseName: subject.course_name, credits: subject.credits, grade: subject.grade })) }]);
                const term = sgpa.ok ? sgpa.value.semesterResults[0].calculation : sgpa;
                return (
                  <li key={result.id}>
                    <Card interactive className="gap-4 p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h3 className="font-semibold">Semester {result.semester_number}</h3>
                          <p className="text-muted-foreground mt-0.5 text-sm">{result.subjects.length} course{result.subjects.length === 1 ? "" : "s"} · Manual record · Version {result.version}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="bg-muted rounded-md px-2.5 py-1 text-sm font-semibold">SGPA {gpaText(term)}</span>
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/results/${result.id}`}>View <ArrowRight aria-hidden /></Link>
                          </Button>
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function ResultCourseTable({ result }: { result: AcademicResultWithSubjects }) {
  return (
    <Card>
      <CardHeader><CardTitle>Recorded course grades</CardTitle><CardDescription>Student-entered facts; no marks, USN, uploaded grade card, or external result lookup is stored.</CardDescription></CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-muted-foreground border-b text-xs tracking-wide uppercase"><tr><th className="px-2 py-2 font-medium">Course</th><th className="px-2 py-2 font-medium">Code</th><th className="px-2 py-2 text-right font-medium">Credits</th><th className="px-2 py-2 text-right font-medium">Grade</th></tr></thead>
          <tbody>{result.subjects.map((subject) => <tr key={subject.id} className="border-b last:border-0"><td className="px-2 py-3 font-medium">{subject.course_name}</td><td className="text-muted-foreground px-2 py-3">{subject.course_code ?? "—"}</td><td className="px-2 py-3 text-right tabular-nums">{subject.credits}</td><td className="px-2 py-3 text-right font-semibold">{subject.grade}</td></tr>)}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export function ResultDetail({ result, allResults }: { result: AcademicResultWithSubjects; allResults: readonly AcademicResultWithSubjects[] }) {
  const summary = calculateAcademicSummary(
    result.scheme,
    allResults
      .filter((item) => item.scheme_id === result.scheme_id)
      .map((item) => ({ semesterNumber: item.semester_number, subjects: item.subjects.map((subject) => ({ courseCode: subject.course_code, courseName: subject.course_name, credits: subject.credits, grade: subject.grade })) }))
  );
  const term = calculateAcademicSummary(result.scheme, [{ semesterNumber: result.semester_number, subjects: result.subjects.map((subject) => ({ courseCode: subject.course_code, courseName: subject.course_name, credits: subject.credits, grade: subject.grade })) }]);
  const sgpa = term.ok ? term.value.semesterResults[0].calculation : term;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-primary text-xs font-semibold tracking-wide uppercase">{result.scheme.name} · manual record</p>
          <h1 className="text-page-title mt-1">Semester {result.semester_number} result</h1>
          <p className="text-muted-foreground mt-1 text-sm">Version {result.version}. Only you can view or change this student-entered record.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm"><Link href={`/results/${result.id}/edit`}><Pencil aria-hidden /> Edit</Link></Button>
          <ResultDeleteButton resultId={result.id} version={result.version} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card variant="gradient"><CardContent className="py-5"><GpaValue calculation={sgpa} label="Semester SGPA" /></CardContent></Card>
        <Card variant="soft"><CardContent className="py-5"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Course facts</p><p className="mt-1 text-2xl font-semibold tracking-tight">{result.subjects.length}</p><p className="text-muted-foreground mt-1 text-xs">Credits and grades shown below are the saved calculation basis.</p></CardContent></Card>
      </div>

      <ResultCourseTable result={result} />
      <AcademicSummaryCard summary={summary} scheme={result.scheme} />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/results">Back to results</Link></Button>
        <Button asChild variant="ghost" size="sm"><Link href="/calculators/cgpa-target"><Calculator aria-hidden /> Plan a CGPA target</Link></Button>
      </div>
    </div>
  );
}
