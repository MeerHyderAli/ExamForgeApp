"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Save } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldHint, Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createAcademicResultAction, updateAcademicResultAction } from "@/features/results/actions";
import { calculateSgpa } from "@/features/results/core";
import { ACADEMIC_GRADES, ACADEMIC_GRADE_LABELS, type AcademicGrade } from "@/features/results/schemes";
import type { AcademicResultWithSubjects, ResultScheme } from "@/lib/data/academic-results";

const blankSubject = () => ({ courseCode: "", courseName: "", credits: "3", grade: "A" as AcademicGrade });
type FormSubject = ReturnType<typeof blankSubject>;

function formSubjects(result?: AcademicResultWithSubjects): FormSubject[] {
  return result
    ? result.subjects.map((subject) => ({ courseCode: subject.course_code ?? "", courseName: subject.course_name, credits: String(subject.credits), grade: subject.grade }))
    : [blankSubject()];
}

/**
 * Manual academic-facts editor. Preview calculations are convenience only;
 * the server independently validates every field and recalculates from these
 * submitted subject facts before persisting anything.
 */
export function ResultForm({ schemes, result }: { schemes: readonly ResultScheme[]; result?: AcademicResultWithSubjects }) {
  const router = useRouter();
  const formId = useId();
  const [schemeId, setSchemeId] = useState(result?.scheme_id ?? schemes[0]?.id ?? "");
  const [semesterNumber, setSemesterNumber] = useState(String(result?.semester_number ?? ""));
  const [subjects, setSubjects] = useState<FormSubject[]>(() => formSubjects(result));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const scheme = useMemo(() => schemes.find((item) => item.id === schemeId) ?? null, [schemeId, schemes]);
  const preview = useMemo(
    () =>
      scheme
        ? calculateSgpa(scheme, subjects.map((subject) => ({ courseName: subject.courseName, credits: Number(subject.credits), grade: subject.grade })))
        : null,
    [scheme, subjects]
  );

  const updateSubject = (index: number, patch: Partial<FormSubject>) => {
    setSubjects((current) => current.map((subject, currentIndex) => (currentIndex === index ? { ...subject, ...patch } : subject)));
    setFieldErrors((current) => ({ ...current, subjects: "" }));
  };

  const setGrade = (index: number, grade: AcademicGrade) => {
    const needsZero = grade === "PP" || grade === "NP" || grade === "IC" || grade === "W";
    updateSubject(index, { grade, ...(needsZero ? { credits: "0" } : {}) });
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setMessage(null);
    const payload = {
      schemeId,
      semesterNumber,
      subjects,
      ...(result ? { resultId: result.id, expectedVersion: result.version } : {}),
    };
    startTransition(async () => {
      let response: Awaited<ReturnType<typeof createAcademicResultAction>>;
      try {
        response = result ? await updateAcademicResultAction(payload) : await createAcademicResultAction(payload);
      } catch {
        response = { ok: false, message: "We couldn't save this result. Please try again." };
      }
      if (response.ok) {
        router.push(`/results/${response.resultId}`);
        router.refresh();
        return;
      }
      setFieldErrors(response.fieldErrors ?? {});
      setMessage(response.message ?? "Please review the highlighted fields and try again.");
    });
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      {message ? (
        <Alert variant="destructive">
          <AlertTitle>Result not saved</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Semester details</CardTitle>
          <CardDescription>Select the regulation-backed scheme and the semester shown on your grade card.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-scheme`}>Scheme</Label>
            <NativeSelect
              id={`${formId}-scheme`}
              value={schemeId}
              onChange={(value) => { setSchemeId(value); setFieldErrors((current) => ({ ...current, schemeId: "" })); }}
              placeholder="Select a supported scheme"
              options={schemes.map((item) => ({ value: item.id, label: item.name }))}
              disabled={pending || !!result}
              aria-invalid={!!fieldErrors.schemeId}
              aria-describedby={fieldErrors.schemeId ? `${formId}-scheme-error` : undefined}
            />
            {fieldErrors.schemeId ? <FieldHint id={`${formId}-scheme-error`} error role="alert">{fieldErrors.schemeId}</FieldHint> : null}
            {result ? <FieldHint>The scheme is fixed after saving so the record remains interpretable.</FieldHint> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-semester`}>Semester</Label>
            <NativeSelect
              id={`${formId}-semester`}
              value={semesterNumber}
              onChange={(value) => { setSemesterNumber(value); setFieldErrors((current) => ({ ...current, semesterNumber: "" })); }}
              placeholder="Select semester"
              options={Array.from({ length: 8 }, (_, index) => ({ value: String(index + 1), label: `Semester ${index + 1}` }))}
              disabled={pending}
              aria-invalid={!!fieldErrors.semesterNumber}
              aria-describedby={fieldErrors.semesterNumber ? `${formId}-semester-error` : undefined}
            />
            {fieldErrors.semesterNumber ? <FieldHint id={`${formId}-semester-error`} error role="alert">{fieldErrors.semesterNumber}</FieldHint> : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Course grades</CardTitle>
          <CardDescription>Enter facts from your grade card. Course code is optional; title, credits, and grade are required.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {fieldErrors.subjects ? <FieldHint error role="alert">{fieldErrors.subjects}</FieldHint> : null}
          {subjects.map((subject, index) => {
            const prefix = `${formId}-course-${index}`;
            return (
              <fieldset key={index} className="relative grid gap-3 rounded-xl border bg-muted/25 p-4 sm:grid-cols-12">
                <legend className="sr-only">Course {index + 1}</legend>
                <div className="sm:col-span-3">
                  <Label htmlFor={`${prefix}-code`}>Course code <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Input id={`${prefix}-code`} value={subject.courseCode} maxLength={50} disabled={pending} onChange={(event) => updateSubject(index, { courseCode: event.target.value })} />
                </div>
                <div className="sm:col-span-4">
                  <Label htmlFor={`${prefix}-name`}>Course title</Label>
                  <Input id={`${prefix}-name`} value={subject.courseName} maxLength={160} required disabled={pending} onChange={(event) => updateSubject(index, { courseName: event.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`${prefix}-credits`}>Credits</Label>
                  <Input id={`${prefix}-credits`} type="number" inputMode="numeric" min="0" max="30" step="1" value={subject.credits} required disabled={pending} onChange={(event) => updateSubject(index, { credits: event.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`${prefix}-grade`}>Grade</Label>
                  <NativeSelect
                    id={`${prefix}-grade`}
                    value={subject.grade}
                    onChange={(value) => setGrade(index, value as AcademicGrade)}
                    placeholder="Grade"
                    options={ACADEMIC_GRADES.map((grade) => ({ value: grade, label: `${grade} · ${ACADEMIC_GRADE_LABELS[grade]}` }))}
                    disabled={pending}
                  />
                </div>
                <div className="flex items-end sm:col-span-1">
                  <Button type="button" variant="ghost" size="icon" disabled={pending || subjects.length === 1} onClick={() => setSubjects((current) => current.filter((_, currentIndex) => currentIndex !== index))} aria-label={`Remove course ${index + 1}`} title="Remove course">
                    <Minus aria-hidden />
                  </Button>
                </div>
              </fieldset>
            );
          })}
          <Button type="button" variant="outline" size="sm" disabled={pending || subjects.length >= 30} onClick={() => setSubjects((current) => [...current, blankSubject()])}>
            <Plus aria-hidden /> Add course
          </Button>
        </CardContent>
      </Card>

      <Card variant="soft">
        <CardContent className="py-5">
          <p className="text-sm font-medium">Calculation preview</p>
          {preview?.ok ? (
            <p className="mt-1 text-sm">SGPA: <strong>{preview.value.gpa.toFixed(2)}</strong> from {preview.value.includedCredits} GPA-bearing credits{preview.value.excludedSubjects ? `; ${preview.value.excludedSubjects} audit/non-credit course${preview.value.excludedSubjects === 1 ? " is" : "s are"} excluded.` : "."}</p>
          ) : (
            <p className="text-muted-foreground mt-1 text-sm">{preview ? preview.message : "Select a supported scheme to preview SGPA."}</p>
          )}
          <p className="text-muted-foreground mt-2 text-xs">Preview is not saved and is recalculated by the server. Results with AB, IC, or DX retain the entered fact but need an official outcome before an SGPA is shown.</p>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={pending}>
          <Save aria-hidden /> {result ? "Save changes" : "Save semester result"}
        </Button>
      </div>
    </form>
  );
}
