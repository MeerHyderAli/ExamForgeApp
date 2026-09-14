import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { examLabel, scopeLabel } from "@/components/admin/document-list";
import { ProcessingStatusBadge, PublicationStatusBadge } from "@/components/admin/document-status-badge";
import { ExtractionViewer } from "@/components/admin/extraction-viewer";
import { DeleteDocumentButton } from "@/components/admin/delete-document-button";
import { OpenDocumentButton } from "@/components/admin/open-document-button";
import { ProcessingActions } from "@/components/admin/processing-actions";
import { PublicationActions } from "@/components/admin/publication-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/features/admin/guards";
import { getDocumentExtractionForAdmin } from "@/features/document-processing/core";
import { formatDate, formatFileSize } from "@/lib/format";
import { getProcessingLimits } from "@/lib/extraction";
import { getStorageStatus } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_MIME_LABELS, DOCUMENT_TYPE_LABELS, EXTRACTION_METHOD_LABELS, RESOURCE_ACCESS_LABELS } from "@/types";

export const metadata: Metadata = { title: "Document · Admin" };

/**
 * Admin document detail (Phase 11B): metadata, processing state, extraction
 * statistics and the extracted text itself. Admin-only end to end — the
 * layout guard, `requireAdmin()` here and RLS on both tables.
 */
export default async function AdminDocumentDetailPage({ params }: PageProps<"/admin/documents/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const supabase = await createClient();
  const result = await getDocumentExtractionForAdmin({ db: supabase }, id);
  if (!result.ok) notFound();
  const { document: d, extraction, text } = result;
  const storageReady = getStorageStatus().state === "ready";
  const minQuality = getProcessingLimits().minQualityScore;
  const exam = examLabel(d);
  const aiReady = d.analysis_enabled && d.processing_status === "ready" && extraction?.status === "completed" && (extraction.qualityScore ?? 0) >= minQuality;

  return (
    <div className="space-y-6">
      <Link href="/admin/documents" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> All documents
      </Link>

      <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 className="text-page-title break-words">{d.title}</h1>
          <p className="text-muted-foreground text-sm break-all">{d.original_filename}</p>
          <div className="flex flex-wrap gap-2">
            <PublicationStatusBadge status={d.publication_status} />
            <ProcessingStatusBadge status={d.processing_status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {storageReady && <OpenDocumentButton documentId={d.id} fileName={d.title} />}
          <PublicationActions documentId={d.id} title={d.title} status={d.publication_status} />
          <ProcessingActions documentId={d.id} title={d.title} status={d.processing_status} storageReady={storageReady} variant="full" />
          <DeleteDocumentButton documentId={d.id} title={d.title} redirectTo="/admin/documents" variant="button" />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Document</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Type</dt><dd>{DOCUMENT_TYPE_LABELS[d.document_type]}{exam ? ` · ${exam}` : ""}</dd>
              <dt className="text-muted-foreground">Scope</dt><dd>{scopeLabel(d)}</dd>
              <dt className="text-muted-foreground">Student access</dt><dd>{RESOURCE_ACCESS_LABELS[d.resource_access]}</dd>
              <dt className="text-muted-foreground">File</dt><dd className="tabular-nums">{DOCUMENT_MIME_LABELS[d.mime_type]} · {formatFileSize(d.file_size)}</dd>
              <dt className="text-muted-foreground">Uploaded</dt><dd>{formatDate(d.created_at)}</dd>
              <dt className="text-muted-foreground">Analysis</dt><dd>{d.analysis_enabled ? "Enabled" : "Disabled (not processed)"}</dd>
              {d.source_url && (<><dt className="text-muted-foreground">Source</dt><dd className="break-all">{d.source_url}</dd></>)}
              {d.processing_status === "failed" && (<><dt className="text-muted-foreground">Last error</dt><dd className="text-destructive">{d.error_message ?? "Processing failed."}</dd></>)}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Extraction</CardTitle></CardHeader>
          <CardContent>
            {!extraction ? (
              <p className="text-muted-foreground text-sm">
                {d.processing_status === "skipped" ? "Analysis is disabled for this document, so it is not processed." : "Not processed yet. Use Process to extract the text."}
              </p>
            ) : (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Result</dt><dd>{extraction.status === "completed" ? "Completed" : "Failed"}{extraction.errorLabel ? ` — ${extraction.errorLabel}` : ""}</dd>
                {extraction.method && (<><dt className="text-muted-foreground">Method</dt><dd>{EXTRACTION_METHOD_LABELS[extraction.method]}</dd></>)}
                <dt className="text-muted-foreground">Pages</dt><dd className="tabular-nums">{extraction.pageCount ?? "—"}{extraction.ocrPages ? ` (${extraction.ocrPages} via OCR)` : ""}</dd>
                <dt className="text-muted-foreground">Characters</dt><dd className="tabular-nums">{extraction.characterCount.toLocaleString("en-IN")}</dd>
                <dt className="text-muted-foreground">Words</dt><dd className="tabular-nums">{extraction.wordCount.toLocaleString("en-IN")}</dd>
                <dt className="text-muted-foreground">Text quality</dt><dd className="tabular-nums">{extraction.qualityScore ?? "—"}{extraction.qualityScore !== null ? ` / 100 (minimum ${minQuality})` : ""}</dd>
                <dt className="text-muted-foreground">Processed</dt><dd>{extraction.processedAt ? formatDate(extraction.processedAt) : "—"}</dd>
                <dt className="text-muted-foreground">AI-ready</dt><dd>{aiReady ? "Yes" : "No"}</dd>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      {text !== null && <ExtractionViewer text={text} />}
    </div>
  );
}
