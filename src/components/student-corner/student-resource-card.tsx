"use client";

import { useState, useTransition } from "react";
import { Download, ExternalLink, Layers, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getMyResourceUrlAction } from "@/features/student-corner/actions";
import { categoryFor, FILE_KIND_LABELS, fileKind } from "@/features/student-corner/constants";
import { CATEGORY_ICONS, FILE_KIND_ICONS } from "@/features/student-corner/icons";
import type { AcademicNames } from "@/features/student-corner/filters";
import { formatDate, formatFileSize } from "@/lib/format";
import { EXAM_SESSION_LABELS, SOURCE_TYPE_LABELS, type ExamSession, type StudentSafeDocument } from "@/types/document";

type Pending = "view" | "download" | null;

/**
 * One academic resource. Shows student-safe metadata only (the DTO has
 * nothing else) and never an id/key. View/Download call the server action,
 * which re-authorizes and presigns a 5-minute URL.
 */
export function StudentResourceCard({ doc, names }: { doc: StudentSafeDocument; names: AcademicNames }) {
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const category = categoryFor(doc.document_type);
  const CategoryIcon = CATEGORY_ICONS[doc.document_type];
  const kind = fileKind(doc.mime_type);
  const FileIcon = FILE_KIND_ICONS[kind];
  const subjectName = doc.subject_id ? names.subjects.get(doc.subject_id) : undefined;
  const mod = doc.module_id ? names.modules.get(doc.module_id) : undefined;
  const semesterWide = doc.subject_id === null;
  const session =
    doc.exam_session && doc.exam_session in EXAM_SESSION_LABELS
      ? EXAM_SESSION_LABELS[doc.exam_session as ExamSession]
      : null;
  const exam = [session && session !== "Unknown" ? session : null, doc.exam_year].filter(Boolean).join(" ");
  const source =
    doc.source_name ?? (doc.source_type !== "unknown" ? SOURCE_TYPE_LABELS[doc.source_type] : null);

  const open = (mode: "view" | "download") => {
    setError(null);
    setPending(mode);
    // Open the tab synchronously (popup-blocker friendly); point it at the URL once signed.
    const win = mode === "view" ? window.open("", "_blank", "noopener") : null;
    startTransition(async () => {
      try {
        const r = await getMyResourceUrlAction({ documentId: doc.id, disposition: mode === "download" ? "download" : "inline" });
        if (!r.ok) {
          win?.close();
          setError(r.message);
          return;
        }
        if (mode === "view") {
          if (win) win.location.href = r.url;
          else window.open(r.url, "_blank", "noopener");
        } else {
          const a = document.createElement("a");
          a.href = r.url;
          a.rel = "noopener";
          a.download = "";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch {
        win?.close();
        setError("Could not open this resource right now. Please try again.");
      } finally {
        setPending(null);
      }
    });
  };

  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">
            <CategoryIcon aria-hidden />
            {category.badge}
          </Badge>
          {semesterWide ? (
            <Badge variant="outline" className="border-primary/40 text-primary">
              <Layers aria-hidden />
              Semester-wide
            </Badge>
          ) : null}
          {mod ? <Badge variant="outline">Module {mod.number}</Badge> : null}
        </div>

        <div className="space-y-1">
          <h3 className="leading-snug font-medium">{doc.title}</h3>
          <p className="text-muted-foreground text-sm">
            {semesterWide
              ? "Semester-wide resource"
              : [subjectName ?? "Subject", mod ? `Module ${mod.number}: ${mod.name}` : null].filter(Boolean).join(" · ")}
          </p>
          {doc.description ? <p className="text-muted-foreground line-clamp-3 text-sm">{doc.description}</p> : null}
        </div>

        <dl className="text-muted-foreground mt-auto flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {exam ? (
            <div className="flex gap-1">
              <dt className="sr-only">Exam</dt>
              <dd className="text-foreground font-medium">{exam}</dd>
            </div>
          ) : null}
          <div className="flex items-center gap-1">
            <dt className="sr-only">File</dt>
            <dd className="flex items-center gap-1">
              <FileIcon className="size-3.5" aria-hidden />
              {FILE_KIND_LABELS[kind]} · {formatFileSize(doc.file_size)}
            </dd>
          </div>
          {source ? (
            <div className="flex gap-1">
              <dt>Source:</dt>
              <dd>{source}</dd>
            </div>
          ) : null}
          <div className="flex gap-1">
            <dt>Added</dt>
            <dd>
              <time dateTime={doc.created_at}>{formatDate(doc.created_at)}</time>
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="button" size="sm" disabled={pending !== null} onClick={() => open("view")}>
            {pending === "view" ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
            {pending === "view" ? "Opening…" : "View"}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={pending !== null} onClick={() => open("download")}>
            {pending === "download" ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            {pending === "download" ? "Downloading…" : "Download"}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="text-destructive min-h-0 text-xs">
          {error ?? (pending ? `${pending === "view" ? "Opening" : "Downloading"} ${doc.title}` : "")}
        </p>
      </CardContent>
    </Card>
  );
}
