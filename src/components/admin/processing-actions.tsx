"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { FileSearch, Loader2, Play, RefreshCw, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { processDocumentAction } from "@/features/document-processing/actions";
import type { ProcessingStatus } from "@/types";

/**
 * Process / Retry / Reprocess / View Extraction controls for one document
 * (Phase 11B), chosen by processing_status. Processing runs in the request
 * (bounded by the server timeout); the row is disabled while it runs and the
 * database-level claim rejects a second concurrent attempt.
 */
export function ProcessingActions({
  documentId,
  title,
  status,
  storageReady,
  variant = "icon",
}: {
  documentId: string;
  title: string;
  status: ProcessingStatus;
  storageReady: boolean;
  variant?: "icon" | "full";
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = () => {
    setMessage(null);
    startTransition(async () => {
      const r = await processDocumentAction({ documentId });
      setMessage(r.ok ? { ok: true, text: "Processing complete." } : { ok: false, text: r.message });
    });
  };

  if (status === "skipped") return null;
  const busy = pending || status === "processing";
  const primary =
    status === "pending"
      ? { label: "Process", Icon: Play }
      : status === "failed"
        ? { label: "Retry", Icon: RotateCcw }
        : status === "ready"
          ? { label: "Reprocess", Icon: RefreshCw }
          : { label: "Processing…", Icon: Loader2 };
  const full = variant === "full";

  return (
    <>
      {status === "ready" && (
        <Button asChild type="button" variant={full ? "outline" : "ghost"} size={full ? "sm" : "icon"} aria-label={`View extraction for ${title}`} title="View extraction">
          <Link href={`/admin/documents/${documentId}`}>
            <FileSearch aria-hidden />
            {full && "View Extraction"}
          </Link>
        </Button>
      )}
      <Button
        type="button"
        variant={full ? "default" : "ghost"}
        size={full ? "sm" : "icon"}
        aria-label={`${primary.label} ${title}`}
        title={message?.text ?? (storageReady ? primary.label : "Configure storage to enable processing")}
        onClick={run}
        disabled={busy || !storageReady}
      >
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <primary.Icon aria-hidden />}
        {full && (busy ? "Processing…" : primary.label)}
      </Button>
      {message && (
        <span role={message.ok ? "status" : "alert"} className={full ? `text-xs ${message.ok ? "text-muted-foreground" : "text-destructive"}` : "sr-only"}>
          {message.text}
        </span>
      )}
    </>
  );
}
