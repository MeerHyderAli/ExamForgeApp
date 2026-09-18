"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Accessible confirmation modal built on the native <dialog> element
 * (same pattern as the delete-document / delete-answer dialogs). Purely
 * presentational — the caller owns `open` and performs the action.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  pending = false,
  confirmDisabled = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  pending?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), desc: useId() };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={ids.title}
      aria-describedby={description ? ids.desc : undefined}
      onClose={() => onOpenChange(false)}
      onCancel={(e) => pending && e.preventDefault()}
      className="bg-card text-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-0 shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="space-y-4 p-6">
          <div className="flex gap-3">
            {tone === "danger" && (
              <span className="bg-danger-soft text-danger flex size-10 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
                <AlertTriangle className="size-5" />
              </span>
            )}
            <div className="min-w-0 space-y-1.5">
              <h2 id={ids.title} className="text-card-title">
                {title}
              </h2>
              {description ? (
                <div id={ids.desc} className="text-muted-foreground text-sm">
                  {description}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending} autoFocus>
              {cancelLabel}
            </Button>
            <Button type="button" variant={tone === "danger" ? "destructive" : "default"} onClick={onConfirm} loading={pending} disabled={confirmDisabled}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
