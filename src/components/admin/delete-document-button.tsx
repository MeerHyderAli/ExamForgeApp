"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { deleteDocumentAction } from "@/features/admin/actions";

/** Trash button → native <dialog> confirmation → server action. */
export function DeleteDocumentButton({ documentId, fileName }: { documentId: string; fileName: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), desc: useId() };

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const r = await deleteDocumentAction({ documentId });
      if (r.ok) setOpen(false);
      else setError(r.message);
    });
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${fileName}`}
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden />
      </Button>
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
                <p>This will permanently remove:</p>
                <p className="text-foreground font-medium break-all">{fileName}</p>
                <p>The source PDF and its metadata will be deleted.</p>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending} autoFocus>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={confirm} disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {pending ? "Deleting..." : "Delete Document"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
