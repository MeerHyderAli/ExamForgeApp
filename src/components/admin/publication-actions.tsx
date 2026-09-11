"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { setPublicationStatusAction } from "@/features/admin/actions";
import { PUBLICATION_TRANSITIONS } from "@/features/admin/schemas";
import type { PublicationStatus } from "@/types";

/**
 * Publish / Archive / Restore controls for one document. Archiving is a
 * soft state change confirmed through a native <dialog>; restore moves an
 * archived document back to DRAFT for review (never straight to published).
 * Permanent deletion lives in `DeleteDocumentButton`. Buttons only render
 * for transitions the lifecycle allows.
 */
export function PublicationActions({
  documentId,
  title,
  status,
}: {
  documentId: string;
  title: string;
  status: PublicationStatus;
}) {
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), desc: useId() };
  const allowed = PUBLICATION_TRANSITIONS[status];

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (confirmArchive && !d.open) d.showModal();
    if (!confirmArchive && d.open) d.close();
  }, [confirmArchive]);

  const run = (next: "draft" | "published" | "archived") => {
    setError(null);
    startTransition(async () => {
      const r = await setPublicationStatusAction({ documentId, status: next });
      if (r.ok) setConfirmArchive(false);
      else setError(r.message);
    });
  };

  if (allowed.length === 0) return null;

  return (
    <>
      {allowed.includes("published") && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-success-text"
          aria-label={`Publish ${title}`}
          title={error ?? "Publish"}
          onClick={() => run("published")}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        </Button>
      )}
      {allowed.includes("draft") && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground"
          aria-label={`Restore ${title} to draft`}
          title={error ?? "Restore to draft"}
          onClick={() => run("draft")}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ArchiveRestore aria-hidden />}
        </Button>
      )}
      {allowed.includes("archived") && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`Archive ${title}`}
          onClick={() => setConfirmArchive(true)}
          disabled={pending}
        >
          <Archive aria-hidden />
        </Button>
      )}
      {error && !confirmArchive && (
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        aria-describedby={ids.desc}
        onClose={() => setConfirmArchive(false)}
        onCancel={(e) => pending && e.preventDefault()}
        className="bg-background text-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
      >
        {confirmArchive && (
          <div className="space-y-4 p-6">
            <div className="space-y-2">
              <h2 id={ids.title} className="text-lg font-semibold">
                Archive document?
              </h2>
              <div id={ids.desc} className="text-muted-foreground space-y-2 text-sm">
                <p className="text-foreground font-medium break-all">{title}</p>
                <p>
                  The document is hidden from active use but nothing is deleted — the file and its metadata stay
                  recoverable.
                </p>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setConfirmArchive(false)} disabled={pending} autoFocus>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={() => run("archived")} disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {pending ? "Archiving..." : "Archive Document"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
