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
import { uploadDocumentAction } from "@/features/admin/actions";
import type { UploadFieldErrors } from "@/features/admin/schemas";
import { DOCUMENT_TYPE_LABELS, EXAM_MONTH_LABELS, EXAM_MONTHS, type DocumentType } from "@/types";

import { AcademicCascade, EMPTY_SELECTION, type AcademicSelection } from "./academic-cascade";

/**
 * Upload one PDF. Client-side checks are UX only; the server action
 * re-validates everything (auth, academics, extension/MIME/magic bytes,
 * size, duplicates).
 */
export function DocumentUploadForm({ maxUploadBytes, storageReady }: { maxUploadBytes: number; storageReady: boolean }) {
  const [sel, setSel] = useState<AcademicSelection>(EMPTY_SELECTION);
  const [type, setType] = useState<DocumentType>("syllabus");
  const [examMonth, setExamMonth] = useState("");
  const [examYear, setExamYear] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<UploadFieldErrors>({});
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const maxMb = Math.floor(maxUploadBytes / (1024 * 1024));

  const onFile = (f: File | null) => {
    setFileName(f?.name ?? null);
    setFieldErrors((e) => ({ ...e, file: undefined }));
    if (!f) return;
    if (!/\.pdf$/i.test(f.name)) setFieldErrors((e) => ({ ...e, file: "Only PDF files are accepted." }));
    else if (f.size > maxUploadBytes) setFieldErrors((e) => ({ ...e, file: `File is too large. Maximum size is ${maxMb} MB.` }));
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
        result = { ok: false, fieldErrors: { file: `The upload was rejected. Maximum size is ${maxMb} MB.` } };
      }
      if (result.ok) {
        setMessage({ kind: "success", text: `"${result.document.file_name}" uploaded successfully.` });
        setFileName(null);
        if (fileRef.current) fileRef.current.value = "";
        setExamMonth("");
        setExamYear("");
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        if (result.message) setMessage({ kind: "error", text: result.message });
      }
    });
  };

  const isQp = type === "question_paper";
  const complete = !!sel.subjectId && !!fileName && (!isQp || (!!examMonth && !!examYear));
  const disabled = pending || !storageReady;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload document</CardTitle>
        <CardDescription>PDF only, up to {maxMb} MB. Choose the subject the document belongs to.</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={submit} className="space-y-6" aria-busy={pending}>
          <fieldset disabled={disabled} className="space-y-6">
            <div className="space-y-3">
              <legend className="text-sm font-medium">Academic context</legend>
              <AcademicCascade value={sel} onChange={setSel} errors={fieldErrors} idPrefix="upload" disabled={disabled} />
              <input type="hidden" name="schemeId" value={sel.schemeId} />
              <input type="hidden" name="branchId" value={sel.branchId} />
              <input type="hidden" name="semesterId" value={sel.semesterId} />
              <input type="hidden" name="subjectId" value={sel.subjectId} />
            </div>

            <div className="space-y-2">
              <Label id="upload-type-label">Document type</Label>
              <RadioGroup
                aria-labelledby="upload-type-label"
                name="documentType"
                value={type}
                onValueChange={(v) => setType(v as DocumentType)}
                className="flex flex-col gap-2 sm:flex-row sm:gap-6"
              >
                {(Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[]).map((t) => (
                  <div key={t} className="flex items-center gap-2">
                    <RadioGroupItem id={`upload-type-${t}`} value={t} />
                    <Label htmlFor={`upload-type-${t}`} className="font-normal">
                      {t === "question_paper" ? "Previous Year Question Paper" : DOCUMENT_TYPE_LABELS[t]}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              {fieldErrors.documentType && <p className="text-destructive text-sm">{fieldErrors.documentType}</p>}
            </div>

            {isQp && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="upload-exam-month">Exam month</Label>
                  <NativeSelect
                    id="upload-exam-month"
                    name="examMonth"
                    value={examMonth}
                    onChange={setExamMonth}
                    options={EXAM_MONTHS.map((m) => ({ value: m, label: EXAM_MONTH_LABELS[m] }))}
                    placeholder="Select month"
                    aria-invalid={fieldErrors.examMonth ? true : undefined}
                  />
                  {fieldErrors.examMonth && <p className="text-destructive text-sm">{fieldErrors.examMonth}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="upload-exam-year">Exam year</Label>
                  <Input
                    id="upload-exam-year"
                    name="examYear"
                    type="number"
                    inputMode="numeric"
                    min={2000}
                    max={2100}
                    placeholder="e.g. 2024"
                    value={examYear}
                    onChange={(e) => setExamYear(e.target.value)}
                    aria-invalid={fieldErrors.examYear ? true : undefined}
                  />
                  {fieldErrors.examYear && <p className="text-destructive text-sm">{fieldErrors.examYear}</p>}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="upload-file">PDF file</Label>
              <Input
                ref={fileRef}
                id="upload-file"
                name="file"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                aria-invalid={fieldErrors.file ? true : undefined}
                aria-describedby={fieldErrors.file ? "upload-file-error" : "upload-file-help"}
                className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1 file:text-sm file:font-medium"
              />
              {fieldErrors.file ? (
                <p id="upload-file-error" className="text-destructive text-sm">
                  {fieldErrors.file}
                </p>
              ) : (
                <p id="upload-file-help" className="text-muted-foreground text-xs">
                  The original file name is kept for display; storage paths never use it.
                </p>
              )}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={disabled || !complete || !!fieldErrors.file}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
              {pending ? "Uploading..." : "Upload Document"}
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
