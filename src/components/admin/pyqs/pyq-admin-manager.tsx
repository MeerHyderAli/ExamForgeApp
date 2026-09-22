"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { AlertTriangle, Archive, CheckCircle2, FileArchive, FileText, ListChecks, RotateCcw, ShieldCheck, Trash2, Upload } from "lucide-react";

import { PyqCoverageCard } from "@/components/pyqs/pyq-coverage-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  bulkExtractPyqQuestionsAction,
  createPyqCollectionAction,
  deletePyqCollectionAction,
  deletePyqFileAction,
  extractPyqQuestionsAction,
  importPyqPdfFilesAction,
  importPyqZipAction,
  previewPyqPdfFilesAction,
  previewPyqZipAction,
  setPyqCollectionStatusAction,
  setPyqFileStatusAction,
  updatePyqFileMetadataAction,
  updatePyqQuestionAction,
  type PyqImportPreviewResult,
  type PyqImportResult,
} from "@/features/pyqs/actions";
import type { PyqCoverageInsight } from "@/features/pyqs/analytics";
import { PYQ_EXTRACTION_LIMIT_LABELS, PYQ_QUESTION_EXTRACTOR_VERSION } from "@/features/pyqs/extraction-constants";
import { examSessionLabel, PYQ_EXAM_SESSIONS, PYQ_UPLOAD_LIMIT_LABELS } from "@/features/pyqs/schemas";
import type { Branch, PyqExtractionJob, PyqQuestion, Scheme, Semester, Subject } from "@/types";

type CollectionRow = {
  id: string;
  branch_id: string;
  exam_year: number;
  exam_session: string;
  title: string;
  description: string | null;
  publication_status: string;
  file_count: number;
  published_file_count: number;
  branch: Branch | null;
};

type FileRow = {
  id: string;
  original_filename: string;
  title: string | null;
  storage_key?: string;
  checksum?: string;
  file_size: number;
  publication_status: string;
  scheme_id: string | null;
  semester_id: string | null;
  subject_id: string | null;
  subject_code: string | null;
  source_name: string | null;
  description: string | null;
};

function statusVariant(status: string): "success" | "warning" | "muted" {
  if (status === "published") return "success";
  if (status === "archived") return "muted";
  return "warning";
}

function importStatusVariant(status: string): "success" | "warning" | "danger" | "muted" {
  if (status === "valid") return "success";
  if (status === "duplicate") return "warning";
  if (status === "unsupported" || status === "invalid") return "danger";
  return "muted";
}

function fmtBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function isExtractionCurrent(file: FileRow, job: PyqExtractionJob | null): boolean {
  return Boolean(job && job.status === "COMPLETED" && job.source_checksum === file.checksum && job.extractor_version === PYQ_QUESTION_EXTRACTOR_VERSION);
}

function extractionDisplayStatus(file: FileRow, job: PyqExtractionJob | null): string {
  if (!job) return "NOT_RUN";
  if (job.status === "COMPLETED" && !isExtractionCurrent(file, job)) return "STALE";
  return job.status;
}

const SUBJECT_CODE_PATTERN = /^[A-Z]{2,10}[0-9][A-Z0-9]{1,12}$/;

function qualityIssues(file: FileRow): string[] {
  const issues: string[] = [];
  if (!file.scheme_id && !file.semester_id && !file.subject_id) issues.push("Unclassified");
  if (file.subject_code && !SUBJECT_CODE_PATTERN.test(file.subject_code.toUpperCase().replace(/[^A-Z0-9]/g, ""))) issues.push("Subject code looks unusual");
  if (!/\.pdf$/i.test(file.original_filename)) issues.push("Filename is not .pdf");
  if (file.storage_key && !/^pyqs\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/.test(file.storage_key)) issues.push("Storage key path is suspicious");
  if (file.checksum && !/^[0-9a-f]{64}$/.test(file.checksum)) issues.push("Checksum format is suspicious");
  return issues;
}

export function PyqAdminManager({
  branches,
  schemes,
  semesters,
  subjects,
  collections,
  selectedCollection,
  files,
  extractionJobs = [],
  extractedQuestions = [],
  analytics,
}: {
  branches: Branch[];
  schemes: Scheme[];
  semesters: Semester[];
  subjects: Subject[];
  collections: CollectionRow[];
  selectedCollection: CollectionRow | null;
  files: FileRow[];
  extractionJobs?: PyqExtractionJob[];
  extractedQuestions?: PyqQuestion[];
  analytics: PyqCoverageInsight | null;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<PyqImportPreviewResult | PyqImportResult | null>(null);
  const zipRef = useRef<HTMLFormElement>(null);
  const pdfRef = useRef<HTMLFormElement>(null);
  const [classification, setClassification] = useState<Record<string, { schemeId: string; semesterId: string }>>(() =>
    Object.fromEntries(files.map((f) => [f.id, { schemeId: f.scheme_id ?? "", semesterId: f.semester_id ?? "" }]))
  );
  const [extractionFilter, setExtractionFilter] = useState<string>("ALL");
  const [selectedExtractionFileIds, setSelectedExtractionFileIds] = useState<string[]>([]);
  const [bulkResultItems, setBulkResultItems] = useState<{ fileId: string; ok: boolean; status: string; message: string }[]>([]);

  const activeBranches = branches.filter((b) => b.is_active);
  const activeSchemes = schemes.filter((s) => s.is_active);
  const activeSemesters = semesters.filter((s) => s.is_active && (!selectedCollection || s.branch_id === selectedCollection.branch_id));
  const activeSubjects = subjects.filter((s) => s.is_active && (!selectedCollection || s.branch_id === selectedCollection.branch_id));

  const selectedTitle = selectedCollection ? `${selectedCollection.branch?.code ?? "Branch"} · ${examSessionLabel(selectedCollection.exam_session)} ${selectedCollection.exam_year}` : null;
  const collectionStatusCounts = {
    draft: collections.filter((c) => c.publication_status === "draft").length,
    published: collections.filter((c) => c.publication_status === "published").length,
    archived: collections.filter((c) => c.publication_status === "archived").length,
    zeroFiles: collections.filter((c) => c.file_count === 0).length,
  };
  const unclassifiedFiles = files.filter((f) => !f.scheme_id && !f.semester_id && !f.subject_id).length;
  const suspiciousFiles = files.filter((f) => qualityIssues(f).some((issue) => issue !== "Unclassified")).length;
  const duplicateFilenamesVisible = files.length - new Set(files.map((f) => f.original_filename.toLowerCase())).size;
  const duplicateStorageKeysVisible = files.filter((f) => f.storage_key).length - new Set(files.map((f) => f.storage_key).filter(Boolean)).size;
  const extractionJobByFile = new Map(extractionJobs.map((job) => [job.pyq_file_id, job]));
  const questionsByFile = new Map<string, PyqQuestion[]>();
  for (const question of extractedQuestions) {
    const rows = questionsByFile.get(question.pyq_file_id) ?? [];
    rows.push(question);
    questionsByFile.set(question.pyq_file_id, rows);
  }
  const visibleFiles = files.filter((file) => {
    if (extractionFilter === "ALL") return true;
    return extractionDisplayStatus(file, extractionJobByFile.get(file.id) ?? null) === extractionFilter;
  });

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, success: string) => {
    setMessage(null);
    startTransition(async () => {
      const result = await fn();
      setMessage(result.ok ? success : result.message ?? "Action failed.");
    });
  };

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Create collection</CardTitle>
            <CardDescription>PYQs are grouped by canonical branch, exam year and simple month session.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                run(() => createPyqCollectionAction(form), "Collection created.");
                e.currentTarget.reset();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="branchId">Branch</Label>
                <select id="branchId" name="branchId" required className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                  <option value="">Select branch</option>
                  {activeBranches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="examYear">Exam year</Label>
                  <Input id="examYear" name="examYear" type="number" min={2000} max={2100} defaultValue={new Date().getFullYear()} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="examSession">Session</Label>
                  <select id="examSession" name="examSession" required className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                    {PYQ_EXAM_SESSIONS.map((s) => <option key={s} value={s}>{examSessionLabel(s)}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input id="title" name="title" placeholder="CSE — June 2025 Question Papers" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" name="description" rows={3} placeholder="Optional admin/student context" />
              </div>
              <Button type="submit" loading={pending}>Create collection</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Collections</CardTitle>
            <CardDescription>Archive-over-delete is the default. Permanent delete is blocked while files exist.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {collections.length === 0 ? <p className="text-muted-foreground text-sm">No PYQ collections yet.</p> : null}
            {collections.map((c) => (
              <div key={c.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/pyqs?collection=${c.id}`} className="font-medium hover:underline">{c.title}</Link>
                    <Badge variant={statusVariant(c.publication_status)}>{statusLabel(c.publication_status)}</Badge>
                    {c.file_count === 0 ? <Badge variant="warning"><AlertTriangle aria-hidden /> Zero files</Badge> : null}
                  </div>
                  <p className="text-muted-foreground text-sm">
                    {c.branch?.code ?? "Branch"} · {examSessionLabel(c.exam_session)} {c.exam_year} · {c.file_count} files ({c.published_file_count} published)
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {c.publication_status !== "published" ? (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqCollectionStatusAction({ collectionId: c.id, status: "published" }), "Collection published.")}><CheckCircle2 aria-hidden /> Publish</Button>
                  ) : null}
                  {c.publication_status !== "archived" ? (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqCollectionStatusAction({ collectionId: c.id, status: "archived" }), "Collection archived.")}><Archive aria-hidden /> Archive</Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqCollectionStatusAction({ collectionId: c.id, status: "draft" }), "Collection restored to draft.")}><RotateCcw aria-hidden /> Restore</Button>
                  )}
                  <Button size="sm" variant="danger" disabled={pending} onClick={() => window.confirm("Permanently delete this empty collection?") && run(() => deletePyqCollectionAction({ collectionId: c.id }), "Collection deleted.")}><Trash2 aria-hidden /> Delete</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {message ? <p role="status" className="rounded-lg border px-4 py-3 text-sm">{message}</p> : null}

      {analytics ? (
        <PyqCoverageCard
          title="Published PYQ coverage analytics"
          description="Administrative content-coverage counts from published stored papers only. These are not predictions, rankings or quality scores."
          insight={analytics}
          showSubjectBreakdown
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck aria-hidden /> Quality overview</CardTitle>
          <CardDescription>Optional academic classification is encouraged but not required. Valid unclassified PYQs can still be published intentionally.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <QualityMetric label="Draft collections" value={collectionStatusCounts.draft} tone="warning" />
          <QualityMetric label="Published collections" value={collectionStatusCounts.published} tone="success" />
          <QualityMetric label="Archived collections" value={collectionStatusCounts.archived} tone="muted" />
          <QualityMetric label="Collections with zero files" value={collectionStatusCounts.zeroFiles} tone={collectionStatusCounts.zeroFiles ? "warning" : "success"} />
          {selectedCollection ? <QualityMetric label="Unclassified files here" value={unclassifiedFiles} tone={unclassifiedFiles ? "warning" : "success"} /> : null}
          {selectedCollection ? <QualityMetric label="Suspicious metadata here" value={suspiciousFiles} tone={suspiciousFiles ? "danger" : "success"} /> : null}
          {selectedCollection ? <QualityMetric label="Duplicate names visible" value={duplicateFilenamesVisible} tone={duplicateFilenamesVisible ? "danger" : "success"} /> : null}
          {selectedCollection ? <QualityMetric label="Storage key collisions visible" value={duplicateStorageKeysVisible} tone={duplicateStorageKeysVisible ? "danger" : "success"} /> : null}
        </CardContent>
      </Card>

      {selectedCollection ? (
        <section className="space-y-6">
          <header className="space-y-1">
            <h2 className="text-2xl font-semibold">{selectedTitle}</h2>
            <p className="text-muted-foreground text-sm">Upload ZIPs or multiple PDFs. Imported files are saved as drafts until reviewed and published.</p>
          </header>

          <div className="grid gap-6 lg:grid-cols-2">
            <UploadCard
              title="ZIP upload"
              description={`Limits: ${PYQ_UPLOAD_LIMIT_LABELS.maxZip}, ${PYQ_UPLOAD_LIMIT_LABELS.maxExtracted}, ${PYQ_UPLOAD_LIMIT_LABELS.maxFiles}, ${PYQ_UPLOAD_LIMIT_LABELS.maxCompressionRatio}.`}
              formRef={zipRef}
              collectionId={selectedCollection.id}
              input={<Input name="zip" type="file" accept=".zip,application/zip" required />}
              preview={() => zipRef.current ? previewPyqZipAction(new FormData(zipRef.current)) : Promise.resolve({ ok: false, message: "Choose a ZIP file." })}
              upload={() => zipRef.current ? importPyqZipAction(new FormData(zipRef.current)) : Promise.resolve({ ok: false, message: "Choose a ZIP file." })}
              setPreview={setPreview}
            />
            <UploadCard
              title="Multiple PDF upload"
              description={`Limits: ${PYQ_UPLOAD_LIMIT_LABELS.maxIndividual}, ${PYQ_UPLOAD_LIMIT_LABELS.maxFiles}. Invalid files are skipped after preview.`}
              formRef={pdfRef}
              collectionId={selectedCollection.id}
              input={<Input name="pdfs" type="file" accept="application/pdf,.pdf" multiple required />}
              preview={() => pdfRef.current ? previewPyqPdfFilesAction(new FormData(pdfRef.current)) : Promise.resolve({ ok: false, message: "Choose PDFs." })}
              upload={() => pdfRef.current ? importPyqPdfFilesAction(new FormData(pdfRef.current)) : Promise.resolve({ ok: false, message: "Choose PDFs." })}
              setPreview={setPreview}
            />
          </div>

          {preview ? <ImportPreview result={preview} /> : null}

          <Card>
            <CardHeader>
              <CardTitle>Question papers</CardTitle>
              <CardDescription>Classification is optional. Use active canonical scheme → semester → subject only when confident.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {files.length === 0 ? <p className="text-muted-foreground text-sm">No PDFs imported yet.</p> : null}
              {files.length > 0 ? (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                    <Field label="Extraction filter">
                      <select value={extractionFilter} onChange={(e) => setExtractionFilter(e.target.value)} className="border-input bg-background rounded-lg border px-3 py-2 text-sm">
                        {['ALL', 'NOT_RUN', 'PENDING', 'PROCESSING', 'COMPLETED', 'NEEDS_REVIEW', 'FAILED', 'STALE'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
                      </select>
                    </Field>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={pending || visibleFiles.length === 0} onClick={() => setSelectedExtractionFileIds(visibleFiles.slice(0, 10).map((file) => file.id))}>Select visible batch</Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending || selectedExtractionFileIds.length === 0}
                        onClick={() => {
                          const ids = selectedExtractionFileIds.slice(0, 10);
                          setBulkResultItems([]);
                          startTransition(async () => {
                            const result = await bulkExtractPyqQuestionsAction({ fileIds: ids });
                            setMessage(result.ok ? result.message : result.message);
                            if (result.ok) setBulkResultItems(result.items);
                          });
                        }}
                      >Run extraction for selected</Button>
                    </div>
                  </div>
                  <p className="text-muted-foreground text-xs">Bulk extraction is bounded to {PYQ_EXTRACTION_LIMIT_LABELS.bulkBatchMaxFiles}; already-current papers are skipped.</p>
                  {bulkResultItems.length ? (
                    <ul className="space-y-1 text-xs">
                      {bulkResultItems.map((item) => <li key={item.fileId} className={item.ok ? "text-success" : "text-warning"}>{item.fileId}: {item.status.replaceAll('_', ' ')} — {item.message}</li>)}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              {visibleFiles.map((file) => {
                const chosen = classification[file.id] ?? { schemeId: file.scheme_id ?? "", semesterId: file.semester_id ?? "" };
                const semesterChoices = activeSemesters.filter((s) => !chosen.schemeId || s.scheme_id === chosen.schemeId);
                const subjectChoices = activeSubjects.filter((s) => !chosen.semesterId || s.semester_id === chosen.semesterId);
                const issues = qualityIssues(file);
                const extractionJob = extractionJobByFile.get(file.id) ?? null;
                const questions = questionsByFile.get(file.id) ?? [];
                return (
                  <div key={file.id} className="space-y-4 rounded-lg border p-4">
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        run(() => updatePyqFileMetadataAction({
                        fileId: file.id,
                        title: fd.get("title"),
                        subjectCode: fd.get("subjectCode"),
                        sourceName: fd.get("sourceName"),
                        description: fd.get("description"),
                        schemeId: fd.get("schemeId"),
                        semesterId: fd.get("semesterId"),
                        subjectId: fd.get("subjectId"),
                      }), "PYQ metadata saved.");
                    }}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1 size-4"
                          checked={selectedExtractionFileIds.includes(file.id)}
                          onChange={(e) => setSelectedExtractionFileIds((prev) => e.target.checked ? [...new Set([...prev, file.id])].slice(0, 10) : prev.filter((id) => id !== file.id))}
                          aria-label={`Select ${file.original_filename} for extraction`}
                        />
                        <div>
                          <h3 className="font-medium">{file.title ?? file.subject_code ?? file.original_filename}</h3>
                          <p className="text-muted-foreground text-sm">{file.original_filename} · {fmtBytes(file.file_size)}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant={statusVariant(file.publication_status)}>{statusLabel(file.publication_status)}</Badge>
                        {issues.map((issue) => <Badge key={issue} variant={issue === "Unclassified" ? "warning" : "danger"}>{issue === "Unclassified" ? null : <AlertTriangle aria-hidden />}{issue}</Badge>)}
                        {file.publication_status !== "published" ? <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqFileStatusAction({ fileId: file.id, status: "published" }), "File published.")}>Publish</Button> : null}
                        {file.publication_status !== "archived" ? <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqFileStatusAction({ fileId: file.id, status: "archived" }), "File archived.")}>Archive</Button> : <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setPyqFileStatusAction({ fileId: file.id, status: "draft" }), "File restored.")}>Restore</Button>}
                        <Button type="button" size="sm" variant="danger" disabled={pending} onClick={() => window.confirm("Permanently delete this PDF and clean up storage?") && run(() => deletePyqFileAction({ fileId: file.id }), "File deleted.")}><Trash2 aria-hidden /> Delete</Button>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      <Field label="Title"><Input name="title" defaultValue={file.title ?? ""} placeholder="Optional display title" /></Field>
                      <Field label="Subject code"><Input name="subjectCode" defaultValue={file.subject_code ?? ""} placeholder="e.g. BCS501" /></Field>
                      <Field label="Source"><Input name="sourceName" defaultValue={file.source_name ?? ""} placeholder="Optional source" /></Field>
                    </div>
                    <div className="grid gap-3 md:grid-cols-3">
                      <Field label="Scheme">
                        <select name="schemeId" defaultValue={file.scheme_id ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm" onChange={(e) => setClassification((prev) => ({ ...prev, [file.id]: { schemeId: e.target.value, semesterId: "" } }))}>
                          <option value="">Unclassified</option>
                          {activeSchemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </Field>
                      <Field label="Semester">
                        <select name="semesterId" value={chosen.semesterId} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm" onChange={(e) => setClassification((prev) => ({ ...prev, [file.id]: { schemeId: chosen.schemeId, semesterId: e.target.value } }))}>
                          <option value="">Unclassified</option>
                          {semesterChoices.map((s) => <option key={s.id} value={s.id}>Semester {s.number}</option>)}
                        </select>
                      </Field>
                      <Field label="Subject">
                        <select name="subjectId" defaultValue={file.subject_id ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                          <option value="">Unclassified</option>
                          {subjectChoices.map((s) => <option key={s.id} value={s.id}>{s.code ? `${s.code} — ` : ""}{s.name}</option>)}
                        </select>
                      </Field>
                    </div>
                    <Field label="Description"><Textarea name="description" defaultValue={file.description ?? ""} rows={2} /></Field>
                    <Button type="submit" size="sm" loading={pending}>Save metadata</Button>
                  </form>
                  <ExtractionPanel
                    file={file}
                    fileId={file.id}
                    job={extractionJob}
                    questions={questions}
                    pending={pending}
                    run={run}
                  />
                </div>
                );
              })}
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

function extractionVariant(status: string | null | undefined): "success" | "warning" | "danger" | "muted" {
  if (status === "COMPLETED") return "success";
  if (status === "FAILED") return "danger";
  if (status === "NEEDS_REVIEW" || status === "PROCESSING" || status === "PENDING" || status === "STALE") return "warning";
  return "muted";
}

function ExtractionPanel({
  file,
  fileId,
  job,
  questions,
  pending,
  run,
}: {
  file: FileRow;
  fileId: string;
  job: PyqExtractionJob | null;
  questions: PyqQuestion[];
  pending: boolean;
  run: (fn: () => Promise<{ ok: boolean; message?: string }>, success: string) => void;
}) {
  const status = extractionDisplayStatus(file, job);
  const current = isExtractionCurrent(file, job);
  const verified = questions.filter((q) => q.extraction_state === "VERIFIED").length;
  const needsReview = questions.filter((q) => q.extraction_state === "NEEDS_REVIEW").length;
  return (
    <section className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-medium"><ListChecks aria-hidden className="mr-1 inline size-4" /> Deterministic question extraction</h4>
            <Badge variant={extractionVariant(status)}>{status.replaceAll("_", " ")}</Badge>
            {job ? <Badge variant={current ? "success" : "warning"}>{current ? "Current" : "Not current"}</Badge> : null}
            <Badge variant="muted">{questions.length} questions</Badge>
            {verified ? <Badge variant="success">{verified} verified</Badge> : null}
            {needsReview ? <Badge variant="warning">{needsReview} need review</Badge> : null}
          </div>
          <p className="text-muted-foreground text-xs">
            Original PDF remains authoritative. Student visibility requires COMPLETED + current source checksum + extractor {PYQ_QUESTION_EXTRACTOR_VERSION} + VERIFIED questions.
          </p>
          {job?.completed_at ? <p className="text-muted-foreground text-xs">Last run: {new Date(job.completed_at).toLocaleString()} · {job.extractor_version} · attempts {job.attempt_count}</p> : null}
          {job?.error_message ? <p className="text-warning text-xs">{job.error_message}</p> : null}
        </div>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => extractPyqQuestionsAction({ fileId }), "Extraction completed.")}>Run / retry extraction</Button>
      </div>
      {questions.length ? (
        <div className="space-y-3">
          {questions.map((question) => <QuestionReviewForm key={question.id} question={question} pending={pending} run={run} />)}
        </div>
      ) : <p className="text-muted-foreground text-sm">No derived questions stored yet. Run extraction, then review candidates before verification.</p>}
    </section>
  );
}

function QuestionReviewForm({ question, pending, run }: { question: PyqQuestion; pending: boolean; run: (fn: () => Promise<{ ok: boolean; message?: string }>, success: string) => void }) {
  return (
    <form
      className="space-y-3 rounded-lg border bg-background p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => updatePyqQuestionAction({
          questionId: question.id,
          expectedUpdatedAt: fd.get("expectedUpdatedAt"),
          questionNumber: fd.get("questionNumber"),
          section: fd.get("section"),
          questionLabel: fd.get("questionLabel"),
          questionText: fd.get("questionText"),
          marks: fd.get("marks"),
          pageStart: fd.get("pageStart"),
          pageEnd: fd.get("pageEnd"),
          extractionState: fd.get("extractionState"),
        }), "Question saved.");
      }}
    >
      <input type="hidden" name="expectedUpdatedAt" value={question.updated_at} />
      <div className="grid gap-3 md:grid-cols-6">
        <Field label="No."><Input name="questionNumber" type="number" min={1} max={999} defaultValue={question.question_number ?? ""} /></Field>
        <Field label="Label"><Input name="questionLabel" defaultValue={question.question_label} required /></Field>
        <Field label="Section"><Input name="section" defaultValue={question.section ?? ""} placeholder="SECTION A" /></Field>
        <Field label="Marks"><Input name="marks" type="number" min={1} max={100} defaultValue={question.marks ?? ""} /></Field>
        <Field label="Page start"><Input name="pageStart" type="number" min={1} max={999} defaultValue={question.page_start ?? ""} /></Field>
        <Field label="Page end"><Input name="pageEnd" type="number" min={1} max={999} defaultValue={question.page_end ?? ""} /></Field>
      </div>
      <Field label="Question text"><Textarea name="questionText" defaultValue={question.question_text} rows={3} required /></Field>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Review state">
          <select name="extractionState" defaultValue={question.extraction_state} className="border-input bg-background rounded-lg border px-3 py-2 text-sm">
            <option value="EXTRACTED">Extracted</option>
            <option value="NEEDS_REVIEW">Needs review</option>
            <option value="VERIFIED">Verified</option>
          </select>
        </Field>
        <p className="text-muted-foreground min-w-0 flex-1 text-xs">Provenance: file-linked row {question.page_start ? `from page ${question.page_start}${question.page_end && question.page_end !== question.page_start ? `–${question.page_end}` : ""}` : "with unknown page"}. Deterministic confidence {(question.extraction_confidence * 100).toFixed(0)}%. Hash is recomputed from normalized text on save.</p>
        <Button type="submit" size="sm" loading={pending}>Save review</Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>;
}

function QualityMetric({ label, value, tone }: { label: string; value: number; tone: "success" | "warning" | "danger" | "muted" }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">{label}</p>
        <Badge variant={tone}>{value}</Badge>
      </div>
    </div>
  );
}

function UploadCard({
  title,
  description,
  formRef,
  collectionId,
  input,
  preview,
  upload,
  setPreview,
}: {
  title: string;
  description: string;
  formRef: RefObject<HTMLFormElement | null>;
  collectionId: string;
  input: ReactNode;
  preview: () => Promise<PyqImportPreviewResult>;
  upload: () => Promise<PyqImportResult>;
  setPreview: (result: PyqImportPreviewResult | PyqImportResult | null) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">{title.includes("ZIP") ? <FileArchive aria-hidden /> : <FileText aria-hidden />} {title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} className="space-y-4">
          <input type="hidden" name="collectionId" value={collectionId} />
          {input}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" loading={pending} onClick={() => startTransition(async () => setPreview(await preview()))}><FileText aria-hidden /> Preview</Button>
            <Button type="button" loading={pending} onClick={() => startTransition(async () => setPreview(await upload()))}><Upload aria-hidden /> Import valid files</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ImportPreview({ result }: { result: PyqImportPreviewResult | PyqImportResult }) {
  if (!result.ok) {
    return <div role="alert" className="border-danger/30 bg-danger-soft text-danger-text rounded-lg border p-4 text-sm">{result.message}</div>;
  }
  const imported = "importedCount" in result ? ` · ${result.importedCount} imported, ${result.skippedCount} skipped` : "";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Import preview</CardTitle>
        <CardDescription>{result.items.length} entries{imported}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-left">
            <tr><th className="py-2 pr-4">Filename</th><th className="py-2 pr-4">Type</th><th className="py-2 pr-4">Size</th><th className="py-2 pr-4">Status</th><th className="py-2">Warnings</th></tr>
          </thead>
          <tbody>
            {result.items.map((item, i) => (
              <tr key={`${item.filename}-${i}`} className="border-t">
                <td className="py-2 pr-4 font-medium">{item.filename}</td>
                <td className="py-2 pr-4">{item.fileType}</td>
                <td className="py-2 pr-4">{fmtBytes(item.size)}</td>
                <td className="py-2 pr-4"><Badge variant={importStatusVariant(item.status)}>{item.status.toUpperCase()}</Badge></td>
                <td className="text-muted-foreground py-2">{[item.error, ...item.warnings].filter(Boolean).join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}