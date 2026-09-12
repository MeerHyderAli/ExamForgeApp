"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { deleteAnswerAction } from "@/features/answers/actions";

/**
 * Explicit delete with confirmation. Uses the native <dialog> element
 * (modal: focus is trapped, Escape closes, background is inert) so no new
 * dependency is needed. On success either navigates (`redirectTo`) or
 * refreshes the current server-rendered list.
 */
export function DeleteAnswerButton({
  answerId,
  questionPreview,
  redirectTo,
  size = "default",
  onError,
}: {
  answerId: string;
  questionPreview: string;
  redirectTo?: string;
  size?: "sm" | "default";
  onError?: (message: string) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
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
      let r: Awaited<ReturnType<typeof deleteAnswerAction>>;
      try {
        r = await deleteAnswerAction(answerId);
      } catch {
        r = { ok: false, message: "We couldn't delete this answer. Please try again." };
      }
      if (r.ok) {
        setOpen(false);
        if (redirectTo) router.push(redirectTo);
        else router.refresh();
      } else {
        setError(r.message);
        onError?.(r.message);
      }
    });
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setOpen(true)}
        aria-label={`Delete answer: ${questionPreview}`}
        className="text-destructive hover:text-destructive"
      >
        <Trash2 aria-hidden /> Delete
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        aria-describedby={ids.desc}
        onClose={() => setOpen(false)}
        onCancel={(e) => {
          if (pending) e.preventDefault();
        }}
        className="bg-background text-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
      >
        {open && (
          <div className="space-y-4 p-6">
            <div className="space-y-1.5">
              <h2 id={ids.title} className="text-lg font-semibold">
                Delete this answer?
              </h2>
              <p id={ids.desc} className="text-muted-foreground text-sm">
                This will permanently remove the generated answer from your history.
              </p>
              <p className="line-clamp-2 text-sm font-medium">{questionPreview}</p>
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
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                {pending ? "Deleting..." : "Delete Answer"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
