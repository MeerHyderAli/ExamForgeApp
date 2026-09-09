"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { deleteDocumentAction } from "@/features/admin/actions";

/**
 * Permanent delete with a native <dialog> confirmation (Phase 11D). One
 * in-flight request at a time (ref guard + disabled controls). On success
 * the list refreshes, or the detail page redirects to /admin/documents.
 */
export function DeleteDocumentButton({
  documentId,
  title,
  redirectTo,
  variant = "icon",
}: {
  documentId: string;
  title: string;
  /** Set on the detail page; the list simply refreshes. */
  redirectTo?: "/admin/documents";
  variant?: "icon" | "button";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), desc: useId() };

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const confirm = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof deleteDocumentAction>>;
      try {
        r = await deleteDocumentAction({ documentId });
      } catch {
        r = { ok: false, code: "delete_failed", message: "We couldn't delete this document. Please try again." };
      }
      inFlight.current = false;
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setOpen(false);
      if (r.storageCleanup === "failed") {
        setNotice("The document was deleted, but its stored file could not be removed. It will be cleaned up separately.");
      }
      if (redirectTo) {
        router.push(`${redirectTo}?deleted=${encodeURIComponent(r.title)}${r.storageCleanup === "failed" ? "&storage=failed" : ""}`);
      } else {
        router.refresh();
      }
    });
  };

  return (
    <>
      {variant === "icon" ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${title} permanently`}
          title="Delete permanently"
          onClick={() => setOpen(true)}
          disabled={pending}
        >
          <Trash2 aria-hidden />
        </Button>
      ) : (
        <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)} disabled={pending}>
          <Trash2 aria-hidden /> Delete permanently
        </Button>
      )}
      {notice && (
        <span role="status" className="sr-only">
          {notice}
        </span>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        aria-describedby={ids.desc}
        onClose={() => setOpen(false)}
        onCancel={(e) => pending && e.preventDefault()}
        className="bg-background text-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
      >
        {open && (
          <div className="space-y-4 p-6">
            <div className="space-y-2">
              <h2 id={ids.title} className="text-lg font-semibold">
                Delete document?
              </h2>
              <div id={ids.desc} className="text-muted-foreground space-y-2 text-sm">
                <p className="text-foreground font-medium break-all">{title}</p>
                <p>
                  This will permanently delete the document and its associated extracted content and generated data. This
                  action cannot be undone.
                </p>
                <p>Important questions curated from this document are kept; they simply lose the link to the source file.</p>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            {pending && (
              <p role="status" className="text-muted-foreground text-sm">
                Deleting document…
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending} autoFocus>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={confirm} disabled={pending} aria-busy={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {pending ? "Deleting..." : "Delete permanently"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
