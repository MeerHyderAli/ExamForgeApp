"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createImportantQuestionAction } from "@/features/important-questions/actions";
import {
  IMPORTANT_QUESTION_MARKS,
  IMPORTANT_QUESTION_MAX_LENGTH,
  IMPORTANT_QUESTION_PRIORITIES,
  IMPORTANT_QUESTION_PRIORITY_LABELS,
} from "@/types";

import { AcademicCascade, EMPTY_SELECTION, type AcademicSelection } from "./academic-cascade";

export const MARKS_OPTIONS = IMPORTANT_QUESTION_MARKS.map((m) => ({ value: String(m), label: `${m} ${m === 1 ? "mark" : "marks"}` }));
export const PRIORITY_OPTIONS = IMPORTANT_QUESTION_PRIORITIES.map((p) => ({ value: p, label: IMPORTANT_QUESTION_PRIORITY_LABELS[p] }));

/**
 * Manual creation form (Phase 11C). The academic scope is verified again on
 * the server; `source_type` is not a field — the server always stores
 * `admin_manual`.
 */
export function ImportantQuestionForm() {
  const router = useRouter();
  const [sel, setSel] = useState<AcademicSelection>(EMPTY_SELECTION);
  const [question, setQuestion] = useState("");
  const [marks, setMarks] = useState("");
  const [priority, setPriority] = useState<string>("important");
  const [publish, setPublish] = useState(false);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    startTransition(async () => {
      const r = await createImportantQuestionAction({
        schemeId: sel.schemeId,
        branchId: sel.branchId,
        semesterId: sel.semesterId,
        subjectId: sel.subjectId,
        moduleId: sel.moduleId,
        question,
        marks,
        priority,
        publicationStatus: publish ? "published" : "draft",
        adminNotes: notes,
      });
      if (r.ok) {
        router.push(`/admin/important-questions?subject=${r.question.subject_id}`);
        router.refresh();
      } else {
        setErrors(r.fieldErrors ?? {});
        setMessage(r.message);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>New important question</CardTitle>
        <CardDescription>Manually curated questions are saved with source “Manual”. Choose the full academic scope; it is verified on the server.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-6" noValidate>
          <AcademicCascade value={sel} onChange={setSel} idPrefix="iq-new" subject="required" showModule errors={errors} disabled={pending} />
          {errors.moduleId && <p className="text-destructive -mt-4 text-sm">{errors.moduleId}</p>}
          <div className="space-y-1.5">
            <Label htmlFor="iq-new-question">Question</Label>
            <Textarea id="iq-new-question" value={question} onChange={(e) => setQuestion(e.target.value)} rows={4} maxLength={IMPORTANT_QUESTION_MAX_LENGTH} required aria-invalid={!!errors.question} disabled={pending} />
            <div className="text-muted-foreground flex justify-between text-xs">
              <span>{errors.question ? <span className="text-destructive">{errors.question}</span> : "Exam-style wording, e.g. “Explain …”, “Derive …”, “Compare …”."}</span>
              <span className="tabular-nums">{question.length}/{IMPORTANT_QUESTION_MAX_LENGTH}</span>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="iq-new-marks">Marks (optional)</Label>
              <NativeSelect id="iq-new-marks" value={marks} onChange={setMarks} options={MARKS_OPTIONS} placeholder="Not specified" allowEmpty disabled={pending} />
              {errors.marks && <p className="text-destructive text-sm">{errors.marks}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iq-new-priority">Priority</Label>
              <NativeSelect id="iq-new-priority" value={priority} onChange={setPriority} options={PRIORITY_OPTIONS} placeholder="Choose priority" disabled={pending} />
              {errors.priority && <p className="text-destructive text-sm">{errors.priority}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iq-new-notes">Admin notes (optional, never shown to students)</Label>
            <Input id="iq-new-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} disabled={pending} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} disabled={pending} className="size-4" />
            Publish immediately (otherwise saved as draft)
          </label>
          {message && (
            <p role="alert" className="text-destructive text-sm">
              {message}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending ? "Saving…" : publish ? "Save & Publish" : "Save Draft"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => router.push("/admin/important-questions")} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
