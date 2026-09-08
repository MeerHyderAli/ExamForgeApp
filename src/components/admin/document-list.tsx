import { FileText } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import {
  DOCUMENT_TYPE_LABELS,
  EXAM_MONTH_LABELS,
  type DocumentSourceWithSubject,
} from "@/types";

import { DeleteDocumentButton } from "./delete-document-button";
import { DocumentStatusBadge } from "./document-status-badge";
import { OpenDocumentButton } from "./open-document-button";

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function examLabel(d: DocumentSourceWithSubject): string {
  return d.document_type === "question_paper" && d.exam_month && d.exam_year
    ? `${EXAM_MONTH_LABELS[d.exam_month]} ${d.exam_year}`
    : "—";
}

export function DocumentList({
  documents,
  filtered,
  storageReady,
}: {
  documents: DocumentSourceWithSubject[];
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
              <p className="text-muted-foreground max-w-sm text-sm">Try clearing a filter or upload a document for this subject.</p>
            </>
          ) : (
            <>
              <p className="font-medium">No documents uploaded yet.</p>
              <p className="text-muted-foreground max-w-sm text-sm">
                Upload your first syllabus or previous-year question paper to start building the academic dataset.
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

  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-xl border md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Uploaded documents</caption>
          <thead className="bg-muted/50 text-muted-foreground text-left text-xs uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">File Name</th>
              <th scope="col" className="px-4 py-3 font-medium">Subject</th>
              <th scope="col" className="px-4 py-3 font-medium">Type</th>
              <th scope="col" className="px-4 py-3 font-medium">Exam</th>
              <th scope="col" className="px-4 py-3 font-medium">File Size</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Uploaded</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {documents.map((d) => (
              <tr key={d.id} className="align-top">
                <td className="max-w-64 px-4 py-3">
                  <p className="truncate font-medium" title={d.file_name}>{d.file_name}</p>
                  {d.status === "failed" && <p className="text-destructive text-xs">Processing failed. Try re-uploading.</p>}
                </td>
                <td className="max-w-56 px-4 py-3">
                  <p className="truncate" title={d.subject.name}>{d.subject.name}</p>
                  {d.subject.code && <p className="text-muted-foreground text-xs">{d.subject.code}</p>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{DOCUMENT_TYPE_LABELS[d.document_type]}</td>
                <td className="px-4 py-3 whitespace-nowrap">{examLabel(d)}</td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatFileSize(d.file_size)}</td>
                <td className="px-4 py-3"><DocumentStatusBadge status={d.status} /></td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDate(d.created_at)}</td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {storageReady && <OpenDocumentButton documentId={d.id} fileName={d.file_name} />}
                  <DeleteDocumentButton documentId={d.id} fileName={d.file_name} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <ul className="space-y-3 md:hidden" aria-label="Uploaded documents">
        {documents.map((d) => (
          <li key={d.id}>
            <Card className="gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium" title={d.file_name}>{d.file_name}</p>
                  <p className="text-muted-foreground truncate text-xs">{d.subject.name}</p>
                </div>
                <div className="flex shrink-0">
                  {storageReady && <OpenDocumentButton documentId={d.id} fileName={d.file_name} />}
                  <DeleteDocumentButton documentId={d.id} fileName={d.file_name} />
                </div>
              </div>
              <dl className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <dt>Type</dt><dd className="text-foreground">{DOCUMENT_TYPE_LABELS[d.document_type]}</dd>
                <dt>Exam</dt><dd className="text-foreground">{examLabel(d)}</dd>
                <dt>Size</dt><dd className="text-foreground tabular-nums">{formatFileSize(d.file_size)}</dd>
                <dt>Uploaded</dt><dd className="text-foreground">{formatDate(d.created_at)}</dd>
              </dl>
              <DocumentStatusBadge status={d.status} />
              {d.status === "failed" && <p className="text-destructive text-xs">Processing failed. Try re-uploading.</p>}
            </Card>
          </li>
        ))}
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
