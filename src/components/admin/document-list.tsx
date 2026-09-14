import Link from "next/link";
import { FileText } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatFileSize } from "@/lib/format";
import {
  DOCUMENT_MIME_LABELS,
  DOCUMENT_TYPE_SHORT_LABELS,
  type DocumentSourceWithScope,
  EXAM_SESSION_LABELS,
} from "@/types";

import { ProcessingStatusBadge, PublicationStatusBadge } from "./document-status-badge";
import { OpenDocumentButton } from "./open-document-button";
import { ProcessingActions } from "./processing-actions";
import { DeleteDocumentButton } from "./delete-document-button";
import { PublicationActions } from "./publication-actions";


/** "Subject · Module 2" / "Whole semester". Scheme/branch/semester are shown via the filters. */
export function scopeLabel(d: DocumentSourceWithScope): string {
  if (!d.subject) return d.document_type === "syllabus" ? "Whole semester" : "Semester-wide";
  const subject = d.subject.code ? `${d.subject.code} — ${d.subject.name}` : d.subject.name;
  return d.module ? `${subject} · Module ${d.module.number}` : subject;
}

export function examLabel(d: DocumentSourceWithScope): string | null {
  if (d.document_type !== "pyq") return null;
  const parts = [d.exam_session ? EXAM_SESSION_LABELS[d.exam_session] : null, d.exam_year].filter(Boolean);
  return parts.length ? parts.join(" ") : "Session not specified";
}

export function DocumentList({
  documents,
  filtered,
  storageReady,
}: {
  documents: DocumentSourceWithScope[];
  filtered: boolean;
  storageReady: boolean;
}) {
  if (documents.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="bg-muted flex size-12 items-center justify-center rounded-full">
            <FileText className="text-muted-foreground size-6" aria-hidden />
          </span>
          {filtered ? (
            <>
              <p className="font-medium">No documents match these filters.</p>
              <p className="text-muted-foreground max-w-sm text-sm">Try clearing a filter or upload a document for this scope.</p>
            </>
          ) : (
            <>
              <p className="font-medium">No documents uploaded yet.</p>
              <p className="text-muted-foreground max-w-sm text-sm">
                Upload your first syllabus, question paper or important-questions file to start building the academic dataset.
              </p>
              <a href="#upload" className="text-primary text-sm font-medium underline-offset-4 hover:underline">
                Upload Document
              </a>
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  const actions = (d: DocumentSourceWithScope) => (
    <>
      {storageReady && <OpenDocumentButton documentId={d.id} fileName={d.title} />}
      <ProcessingActions documentId={d.id} title={d.title} status={d.processing_status} storageReady={storageReady} />
      <PublicationActions documentId={d.id} title={d.title} status={d.publication_status} />
      <DeleteDocumentButton documentId={d.id} title={d.title} />
    </>
  );

  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-xl border md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Uploaded documents</caption>
          <thead className="bg-muted/50 text-muted-foreground text-left text-xs uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Title</th>
              <th scope="col" className="px-4 py-3 font-medium">Type</th>
              <th scope="col" className="px-4 py-3 font-medium">Scope</th>
              <th scope="col" className="px-4 py-3 font-medium">File</th>
              <th scope="col" className="px-4 py-3 font-medium">Publication</th>
              <th scope="col" className="px-4 py-3 font-medium">Processing</th>
              <th scope="col" className="px-4 py-3 font-medium">Uploaded</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {documents.map((d) => {
              const exam = examLabel(d);
              return (
                <tr key={d.id} className="align-top">
                  <td className="max-w-72 px-4 py-3">
                    <div className="flex items-center gap-2"><Link href={`/admin/documents/${d.id}`} className="block truncate font-medium underline-offset-4 hover:underline" title={d.title}>{d.title}</Link>{d.resource_access === "PREMIUM" ? <Badge variant="premium">Plus</Badge> : null}</div>
                    <p className="text-muted-foreground truncate text-xs" title={d.original_filename}>{d.original_filename}</p>
                    {d.processing_status === "failed" && <p className="text-destructive text-xs">{d.error_message ?? "Processing failed."}</p>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <p>{DOCUMENT_TYPE_SHORT_LABELS[d.document_type]}</p>
                    {exam && <p className="text-muted-foreground text-xs">{exam}</p>}
                  </td>
                  <td className="max-w-56 px-4 py-3">
                    <p className="truncate" title={scopeLabel(d)}>{scopeLabel(d)}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                    {DOCUMENT_MIME_LABELS[d.mime_type]} · {formatFileSize(d.file_size)}
                  </td>
                  <td className="px-4 py-3"><PublicationStatusBadge status={d.publication_status} /></td>
                  <td className="px-4 py-3"><ProcessingStatusBadge status={d.processing_status} /></td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(d.created_at)}</td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">{actions(d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <ul className="space-y-3 md:hidden" aria-label="Uploaded documents">
        {documents.map((d) => {
          const exam = examLabel(d);
          return (
            <li key={d.id}>
              <Card className="gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2"><Link href={`/admin/documents/${d.id}`} className="block truncate font-medium underline-offset-4 hover:underline" title={d.title}>{d.title}</Link>{d.resource_access === "PREMIUM" ? <Badge variant="premium">Plus</Badge> : null}</div>
                    <p className="text-muted-foreground truncate text-xs">{scopeLabel(d)}</p>
                  </div>
                  <div className="flex shrink-0">{actions(d)}</div>
                </div>
                <dl className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <dt>Type</dt><dd className="text-foreground">{DOCUMENT_TYPE_SHORT_LABELS[d.document_type]}{exam ? ` · ${exam}` : ""}</dd>
                  <dt>File</dt><dd className="text-foreground tabular-nums">{DOCUMENT_MIME_LABELS[d.mime_type]} · {formatFileSize(d.file_size)}</dd>
                  <dt>Uploaded</dt><dd className="text-foreground">{formatDate(d.created_at)}</dd>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <PublicationStatusBadge status={d.publication_status} />
                  <ProcessingStatusBadge status={d.processing_status} />
                </div>
                {d.processing_status === "failed" && <p className="text-destructive text-xs">{d.error_message ?? "Processing failed."}</p>}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function DocumentListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading documents">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}
