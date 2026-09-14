"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, Upload } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { StatusMessage } from "@/components/profile/settings-section";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { uploadDocumentAction } from "@/features/admin/actions";
import { ACCEPTED_FILE_TYPES_ATTR, ACCEPTED_FILE_TYPES_LABEL, defaultAnalysisEnabled, type UploadFieldErrors } from "@/features/admin/schemas";
import {
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  RESOURCE_ACCESS_LABELS,
  RESOURCE_ACCESS_LEVELS,
  type DocumentType,
  type ResourceAccess,
  EXAM_SESSION_LABELS,
  EXAM_SESSIONS,
  SOURCE_TYPE_LABELS,
  SOURCE_TYPES,
} from "@/types";

import { AcademicCascade, EMPTY_SELECTION, type AcademicSelection } from "./academic-cascade";

/**
 * Upload one PDF / JPEG / PNG. The form adapts to the document type
 * (Phase 11A.1): syllabus = semester only; PYQ = optional subject + exam
 * metadata; important questions = optional subject → optional module.
 * Client-side checks are UX only; the server action re-validates everything
 * (auth, academic scope, extension/MIME/magic bytes, size, duplicates).
 */

const TYPE_HELP: Record<DocumentType, string> = {
  syllabus: "The complete syllabus for one semester (all subjects). Not tied to a subject.",
  pyq: "A question paper. Leave the subject empty for a combined or multi-subject collection.",
  important_questions: "Ready-made important questions (no AI processing). Optionally narrow to a subject and module.",
};

const ACCEPT = ACCEPTED_FILE_TYPES_ATTR;

export function DocumentUploadForm({
  pdfMaxBytes,
  imageMaxBytes,
  storageReady,
}: {
  pdfMaxBytes: number;
  imageMaxBytes: number;
  storageReady: boolean;
}) {
  const [sel, setSel] = useState<AcademicSelection>(EMPTY_SELECTION);
  const [type, setType] = useState<DocumentType>("syllabus");
  const [resourceAccess, setResourceAccess] = useState<ResourceAccess>("CORE");
  const [analysis, setAnalysis] = useState(defaultAnalysisEnabled("syllabus"));
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState("unknown");
  const [examSession, setExamSession] = useState("");
  const [examYear, setExamYear] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<UploadFieldErrors>({});
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pdfMb = Math.floor(pdfMaxBytes / (1024 * 1024));
  const imageMb = Math.floor(imageMaxBytes / (1024 * 1024));

  const changeType = (next: DocumentType) => {
    setType(next);
    setAnalysis(defaultAnalysisEnabled(next));
    setFieldErrors({});
    // Drop scope levels the new type does not allow.
    setSel((s) => ({
      ...s,
      subjectId: next === "syllabus" ? "" : s.subjectId,
      moduleId: next === "important_questions" ? s.moduleId : "",
    }));
    if (next !== "pyq") {
      setExamSession("");
      setExamYear("");
    }
  };

  const onFile = (f: File | null) => {
    setFileName(f?.name ?? null);
    setFieldErrors((e) => ({ ...e, file: undefined }));
    if (!f) return;
    const isPdf = /\.(pdf|docx)$/i.test(f.name);
    const isImage = /\.(jpe?g|png)$/i.test(f.name);
    if (!isPdf && !isImage) setFieldErrors((e) => ({ ...e, file: `Only ${ACCEPTED_FILE_TYPES_LABEL} files are accepted.` }));
    else if (isPdf && f.size > pdfMaxBytes) setFieldErrors((e) => ({ ...e, file: `File is too large. Maximum size is ${pdfMb} MB for documents.` }));
    else if (isImage && f.size > imageMaxBytes) setFieldErrors((e) => ({ ...e, file: `File is too large. Maximum size is ${imageMb} MB for images.` }));
  };

  const submit = (formData: FormData) => {
    setMessage(null);
    setFieldErrors({});
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof uploadDocumentAction>>;
      try {
        result = await uploadDocumentAction(formData);
      } catch {
        // The request itself was refused (e.g. the Server Action body limit,
        // which is aligned with DOCUMENT_MAX_UPLOAD_MB) or the network dropped.
        result = { ok: false, fieldErrors: { file: `The upload was rejected. Maximum size is ${pdfMb} MB.` } };
      }
      if (result.ok) {
        setMessage({ kind: "success", text: `"${result.document.title}" uploaded as a draft.` });
        formRef.current?.reset();
        setFileName(null);
        setTitle("");
        setExamSession("");
        setExamYear("");
        setSourceType("unknown");
        setAnalysis(defaultAnalysisEnabled(type));
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        if (result.message) setMessage({ kind: "error", text: result.message });
      }
    });
  };

  const isPyq = type === "pyq";
  const isIq = type === "important_questions";
  const scopeComplete = !!sel.schemeId && !!sel.branchId && !!sel.semesterId;
  const complete = scopeComplete && !!fileName && title.trim().length > 0;
  const disabled = pending || !storageReady;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload document</CardTitle>
        <CardDescription>
          PDF up to {pdfMb} MB, or JPEG/PNG up to {imageMb} MB. New documents are saved as drafts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={submit} className="space-y-6" aria-busy={pending}>
          <fieldset disabled={disabled} className="space-y-6">
            <div className="space-y-2">
              <Label id="upload-type-label">Document type</Label>
              <RadioGroup
                aria-labelledby="upload-type-label"
                name="documentType"
                value={type}
                onValueChange={(v) => changeType(v as DocumentType)}
                className="flex flex-col gap-2 sm:flex-row sm:gap-6"
              >
                {DOCUMENT_TYPES.map((t) => (
                  <div key={t} className="flex items-center gap-2">
                    <RadioGroupItem id={`upload-type-${t}`} value={t} />
                    <Label htmlFor={`upload-type-${t}`} className="font-normal">
                      {DOCUMENT_TYPE_LABELS[t]}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              <p className="text-muted-foreground text-xs">{TYPE_HELP[type]}</p>
              {fieldErrors.documentType && <p className="text-destructive text-sm">{fieldErrors.documentType}</p>}
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/20 p-4">
              <Label id="upload-access-label">Student access</Label>
              <RadioGroup
                aria-labelledby="upload-access-label"
                name="resourceAccess"
                value={resourceAccess}
                onValueChange={(value) => setResourceAccess(value as ResourceAccess)}
                className="grid gap-2 sm:grid-cols-2"
              >
                {RESOURCE_ACCESS_LEVELS.map((access) => (
                  <Label key={access} htmlFor={`upload-access-${access}`} className="flex cursor-pointer items-start gap-2 rounded-md border bg-card p-3 text-sm font-normal has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]">
                    <RadioGroupItem id={`upload-access-${access}`} value={access} className="mt-0.5" />
                    <span><span className="block font-medium">{RESOURCE_ACCESS_LABELS[access]}</span><span className="text-muted-foreground text-xs">{access === "CORE" ? "Visible to every student in the published academic scope." : "Visible only with a current, server-verified Plus entitlement."}</span></span>
                  </Label>
                ))}
              </RadioGroup>
              {fieldErrors.resourceAccess ? <p className="text-destructive text-sm">{fieldErrors.resourceAccess}</p> : null}
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium">Academic scope</p>
              <AcademicCascade
                value={sel}
                onChange={setSel}
                errors={fieldErrors}
                idPrefix="upload"
                disabled={disabled}
                subject={type === "syllabus" ? "hidden" : "optional"}
                showModule={isIq}
              />
              <input type="hidden" name="schemeId" value={sel.schemeId} />
              <input type="hidden" name="branchId" value={sel.branchId} />
              <input type="hidden" name="semesterId" value={sel.semesterId} />
              <input type="hidden" name="subjectId" value={type === "syllabus" ? "" : sel.subjectId} />
              <input type="hidden" name="moduleId" value={isIq ? sel.moduleId : ""} />
            </div>

            {isPyq && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="upload-exam-session">Exam session (optional)</Label>
                  <NativeSelect
                    id="upload-exam-session"
                    name="examSession"
                    value={examSession}
                    onChange={setExamSession}
                    options={EXAM_SESSIONS.map((m) => ({ value: m, label: EXAM_SESSION_LABELS[m] }))}
                    placeholder="Not specified"
                    allowEmpty
                    aria-invalid={fieldErrors.examSession ? true : undefined}
                  />
                  {fieldErrors.examSession && <p className="text-destructive text-sm">{fieldErrors.examSession}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="upload-exam-year">Exam year (optional)</Label>
                  <Input
                    id="upload-exam-year"
                    name="examYear"
                    type="number"
                    inputMode="numeric"
                    min={2000}
                    max={2100}
                    placeholder="e.g. 2025"
                    value={examYear}
                    onChange={(e) => setExamYear(e.target.value)}
                    aria-invalid={fieldErrors.examYear ? true : undefined}
                  />
                  {fieldErrors.examYear && <p className="text-destructive text-sm">{fieldErrors.examYear}</p>}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="upload-title">Title</Label>
                <Input
                  id="upload-title"
                  name="title"
                  maxLength={200}
                  placeholder={
                    isPyq
                      ? "e.g. Data Structures and Applications – January 2025"
                      : isIq
                        ? "e.g. Data Structures – Module 2 Important Questions"
                        : "e.g. 2022 Scheme CSE – Semester 3 Syllabus"
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  aria-invalid={fieldErrors.title ? true : undefined}
                  aria-describedby={fieldErrors.title ? "upload-title-error" : "upload-title-help"}
                />
                {fieldErrors.title ? (
                  <p id="upload-title-error" className="text-destructive text-sm">{fieldErrors.title}</p>
                ) : (
                  <p id="upload-title-help" className="text-muted-foreground text-xs">Shown to students later — not the filename.</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upload-description">Description (optional)</Label>
                <Textarea id="upload-description" name="description" maxLength={2000} rows={2} aria-invalid={fieldErrors.description ? true : undefined} />
                {fieldErrors.description && <p className="text-destructive text-sm">{fieldErrors.description}</p>}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="upload-source-type">Source type</Label>
                <NativeSelect
                  id="upload-source-type"
                  name="sourceType"
                  value={sourceType}
                  onChange={setSourceType}
                  options={SOURCE_TYPES.map((s) => ({ value: s, label: SOURCE_TYPE_LABELS[s] }))}
                  placeholder="Select source"
                  aria-invalid={fieldErrors.sourceType ? true : undefined}
                />
                {fieldErrors.sourceType && <p className="text-destructive text-sm">{fieldErrors.sourceType}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upload-source-name">Source name (optional)</Label>
                <Input id="upload-source-name" name="sourceName" maxLength={200} placeholder="e.g. Visvesvaraya Technological University" aria-invalid={fieldErrors.sourceName ? true : undefined} />
                {fieldErrors.sourceName && <p className="text-destructive text-sm">{fieldErrors.sourceName}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upload-source-url">Source URL (optional)</Label>
                <Input id="upload-source-url" name="sourceUrl" type="url" inputMode="url" placeholder="https://" aria-invalid={fieldErrors.sourceUrl ? true : undefined} />
                {fieldErrors.sourceUrl && <p className="text-destructive text-sm">{fieldErrors.sourceUrl}</p>}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upload-file">File</Label>
              <Input
                ref={fileRef}
                id="upload-file"
                name="file"
                type="file"
                accept={ACCEPT}
                onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                aria-invalid={fieldErrors.file ? true : undefined}
                aria-describedby={fieldErrors.file ? "upload-file-error" : "upload-file-help"}
                className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1 file:text-sm file:font-medium"
              />
              {fieldErrors.file ? (
                <p id="upload-file-error" className="text-destructive text-sm">{fieldErrors.file}</p>
              ) : (
                <p id="upload-file-help" className="text-muted-foreground text-xs">
                  PDF, DOCX, PNG, JPG or JPEG. The original file name is kept for reference; storage paths never use it.
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-lg border p-4">
              <div className="flex items-start gap-3">
                <input
                  id="upload-analysis"
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={analysis}
                  onChange={(e) => setAnalysis(e.target.checked)}
                />
                <input type="hidden" name="analysisEnabled" value={analysis ? "true" : "false"} />
                <div className="space-y-0.5">
                  <Label htmlFor="upload-analysis">Enable future AI analysis</Label>
                  <p className="text-muted-foreground text-xs">
                    {isIq
                      ? "Off by default: directly uploaded important questions are used as-is."
                      : "On by default: syllabus and question papers are queued for extraction and analysis in a later phase."}
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upload-admin-notes">
                  Admin notes <span className="text-muted-foreground font-normal">(internal — never shown to students)</span>
                </Label>
                <Textarea id="upload-admin-notes" name="adminNotes" maxLength={4000} rows={2} aria-invalid={fieldErrors.adminNotes ? true : undefined} />
                {fieldErrors.adminNotes && <p className="text-destructive text-sm">{fieldErrors.adminNotes}</p>}
              </div>
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={disabled || !complete || !!fieldErrors.file}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
              {pending ? "Uploading..." : "Save as Draft"}
            </Button>
            {!storageReady && (
              <p className="text-muted-foreground text-sm">Uploads are disabled until document storage is configured.</p>
            )}
          </div>
          {message && <StatusMessage kind={message.kind}>{message.text}</StatusMessage>}
        </form>
      </CardContent>
    </Card>
  );
}
