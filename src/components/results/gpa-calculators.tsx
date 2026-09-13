"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  calculateCgpaFromSemesterGpas,
  calculateSgpa,
  convertCgpaToPercentage,
  planCgpaTargetFromCurrentCgpa,
} from "@/features/results/core";
import { targetCalculatorSchema } from "@/features/results/schemas";
import { ACADEMIC_GRADES, ACADEMIC_GRADE_LABELS, PUBLIC_VTU_BE_BTECH_2022_SCHEME, type AcademicGrade } from "@/features/results/schemes";

export function CalculatorNav({ active }: { active: "sgpa" | "cgpa" | "cgpa-target" }) {
  const links = [
    { href: "/calculators/sgpa", id: "sgpa", label: "SGPA" },
    { href: "/calculators/cgpa", id: "cgpa", label: "CGPA" },
    { href: "/calculators/cgpa-target", id: "cgpa-target", label: "CGPA target" },
  ] as const;
  return (
    <nav aria-label="Academic calculators" className="flex flex-wrap gap-2">
      {links.map((link) => (
        <Button key={link.id} asChild variant={link.id === active ? "default" : "outline"} size="sm">
          <Link href={link.href} aria-current={link.id === active ? "page" : undefined}>{link.label}</Link>
        </Button>
      ))}
    </nav>
  );
}

function CalculatorNotice() {
  return (
    <Alert variant="info">
      <AlertTitle>VTU B.E./B.Tech. 2022 Scheme only</AlertTitle>
      <AlertDescription>These local calculators use the documented 2022 rule set. They do not save data, fetch VTU results, or replace an official grade card.</AlertDescription>
    </Alert>
  );
}

const gradeOptions = ACADEMIC_GRADES.map((grade) => ({ value: grade, label: `${grade} · ${ACADEMIC_GRADE_LABELS[grade]}` }));

export function SgpaCalculator() {
  const formId = useId();
  const [courses, setCourses] = useState([{ credits: "3", grade: "A" as AcademicGrade }]);
  const calculation = useMemo(
    () => calculateSgpa(PUBLIC_VTU_BE_BTECH_2022_SCHEME, courses.map((course, index) => ({ courseName: `Course ${index + 1}`, credits: Number(course.credits), grade: course.grade }))),
    [courses]
  );

  const change = (index: number, patch: Partial<(typeof courses)[number]>) => setCourses((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));

  return (
    <div className="space-y-5">
      <CalculatorNotice />
      <Card>
        <CardHeader><CardTitle>Course grades</CardTitle><CardDescription>Grade points are weighted by the entered course credits. F is included at 0; audit and non-credit grades are excluded as the documented rule requires.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {courses.map((course, index) => (
            <div key={index} className="grid gap-3 rounded-xl border bg-muted/25 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div><Label htmlFor={`${formId}-credit-${index}`}>Course {index + 1} credits</Label><Input id={`${formId}-credit-${index}`} type="number" inputMode="numeric" min="0" max="30" step="1" value={course.credits} onChange={(event) => change(index, { credits: event.target.value })} /></div>
              <div><Label htmlFor={`${formId}-grade-${index}`}>Grade</Label><NativeSelect id={`${formId}-grade-${index}`} value={course.grade} onChange={(value) => { const grade = value as AcademicGrade; change(index, { grade, ...( ["PP", "NP", "IC", "W"].includes(grade) ? { credits: "0" } : {}) }); }} placeholder="Choose grade" options={gradeOptions} /></div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove course ${index + 1}`} disabled={courses.length === 1} onClick={() => setCourses((items) => items.filter((_, itemIndex) => itemIndex !== index))}><Minus aria-hidden /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" disabled={courses.length >= 30} onClick={() => setCourses((items) => [...items, { credits: "3", grade: "A" }])}><Plus aria-hidden /> Add course</Button>
        </CardContent>
      </Card>
      <CalculatorResult title="Your SGPA" calculation={calculation.ok ? calculation.value.gpa.toFixed(2) : null} message={calculation.ok ? `${calculation.value.includedCredits} GPA-bearing credits` : calculation.message} />
    </div>
  );
}

export function CgpaCalculator() {
  const formId = useId();
  const [semesters, setSemesters] = useState([{ sgpa: "", credits: "" }]);
  const calculation = useMemo(
    () => calculateCgpaFromSemesterGpas(PUBLIC_VTU_BE_BTECH_2022_SCHEME, semesters.map((semester) => ({ sgpa: Number(semester.sgpa), credits: Number(semester.credits) }))),
    [semesters]
  );
  const percentage = calculation.ok ? convertCgpaToPercentage(PUBLIC_VTU_BE_BTECH_2022_SCHEME, calculation.value.gpa) : null;
  const change = (index: number, patch: Partial<(typeof semesters)[number]>) => setSemesters((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));

  return (
    <div className="space-y-5">
      <CalculatorNotice />
      <Card>
        <CardHeader><CardTitle>Semester SGPAs</CardTitle><CardDescription>Enter the SGPA shown on each grade card and its total GPA-bearing credits. CGPA is credit-weighted, never a simple average of semester SGPAs.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {semesters.map((semester, index) => (
            <div key={index} className="grid gap-3 rounded-xl border bg-muted/25 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div><Label htmlFor={`${formId}-sgpa-${index}`}>Semester {index + 1} SGPA</Label><Input id={`${formId}-sgpa-${index}`} type="number" inputMode="decimal" min="0" max="10" step="0.01" value={semester.sgpa} onChange={(event) => change(index, { sgpa: event.target.value })} /></div>
              <div><Label htmlFor={`${formId}-credits-${index}`}>GPA-bearing credits</Label><Input id={`${formId}-credits-${index}`} type="number" inputMode="numeric" min="1" max="30" step="1" value={semester.credits} onChange={(event) => change(index, { credits: event.target.value })} /></div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove semester ${index + 1}`} disabled={semesters.length === 1} onClick={() => setSemesters((items) => items.filter((_, itemIndex) => itemIndex !== index))}><Minus aria-hidden /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" disabled={semesters.length >= 8} onClick={() => setSemesters((items) => [...items, { sgpa: "", credits: "" }])}><Plus aria-hidden /> Add semester</Button>
        </CardContent>
      </Card>
      <CalculatorResult title="Your CGPA" calculation={calculation.ok ? calculation.value.gpa.toFixed(2) : null} message={calculation.ok ? `${calculation.value.includedCredits} GPA-bearing credits${percentage?.ok ? ` · ${percentage.value.toFixed(2)}% using clause 22OB 6.7` : ""}` : calculation.message} />
      {calculation.ok ? <p className="text-muted-foreground text-xs">Clause 22OB 6.7 says the CGPA × 10 conversion may be used for employment/higher studies. It is not official certification.</p> : null}
    </div>
  );
}

export function CgpaTargetCalculator() {
  const formId = useId();
  const [values, setValues] = useState({ currentCgpa: "", completedCredits: "", plannedCredits: "", targetCgpa: "" });
  const parsed = targetCalculatorSchema.safeParse(values);
  const calculation = parsed.success
    ? planCgpaTargetFromCurrentCgpa(PUBLIC_VTU_BE_BTECH_2022_SCHEME, parsed.data)
    : null;
  const change = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <div className="space-y-5">
      <CalculatorNotice />
      <Card>
        <CardHeader><CardTitle>Plan a CGPA target</CardTitle><CardDescription>Estimate the credit-weighted average needed across a known set of future credits. This is planning guidance, not a prediction or academic classification.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div><Label htmlFor={`${formId}-current`}>Current CGPA</Label><Input id={`${formId}-current`} type="number" inputMode="decimal" min="0" max="10" step="0.01" value={values.currentCgpa} onChange={(event) => change("currentCgpa", event.target.value)} /></div>
          <div><Label htmlFor={`${formId}-completed`}>Completed GPA-bearing credits</Label><Input id={`${formId}-completed`} type="number" inputMode="numeric" min="0" step="1" value={values.completedCredits} onChange={(event) => change("completedCredits", event.target.value)} /></div>
          <div><Label htmlFor={`${formId}-planned`}>Planned future credits</Label><Input id={`${formId}-planned`} type="number" inputMode="numeric" min="1" max="240" step="1" value={values.plannedCredits} onChange={(event) => change("plannedCredits", event.target.value)} /></div>
          <div><Label htmlFor={`${formId}-target`}>Target CGPA</Label><Input id={`${formId}-target`} type="number" inputMode="decimal" min="0" max="10" step="0.01" value={values.targetCgpa} onChange={(event) => change("targetCgpa", event.target.value)} /></div>
        </CardContent>
      </Card>
      <CalculatorResult
        title="Target plan"
        calculation={calculation?.ok ? `${calculation.value.requiredAverage.toFixed(2)} required average` : null}
        message={calculation ? calculation.ok ? `Best possible with these credits: ${calculation.value.bestPossibleCgpa.toFixed(2)}${calculation.value.alreadyAtTarget ? " · Your entered current CGPA is already at target." : ""}` : calculation.message : "Enter all four values to calculate."}
      />
    </div>
  );
}

function CalculatorResult({ title, calculation, message }: { title: string; calculation: string | null; message: string }) {
  return (
    <Card variant={calculation ? "gradient" : "soft"} aria-live="polite">
      <CardContent className="py-5"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</p><p className="mt-1 text-3xl font-semibold tracking-tight">{calculation ?? "—"}</p><p className="text-muted-foreground mt-1 text-sm">{message}</p></CardContent>
    </Card>
  );
}
