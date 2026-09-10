"use client";

import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";

/**
 * Accessible confirmation: focus moves in, Escape cancels, focus returns
 * to the trigger via the caller. Inline (no portal) so it works without a
 * dialog library; `aria-modal` is intentionally omitted because the rest of
 * the page stays interactive for keyboard users.
 */
export function ExamSubmitDialog({ unanswered, pending, onCancel, onConfirm }: { unanswered: number; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-labelledby="exam-submit-title"
      aria-describedby="exam-submit-desc"
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && !pending && onCancel()}
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm outline-none"
    >
      <h3 id="exam-submit-title" className="font-medium">
        Submit exam?
      </h3>
      <p id="exam-submit-desc" className="text-muted-foreground text-sm">
        {unanswered > 0
          ? `${unanswered} ${unanswered === 1 ? "question is" : "questions are"} unanswered. Unanswered questions score zero.`
          : "All questions are answered."}{" "}
        Once submitted, answers can&apos;t be changed.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onCancel} disabled={pending}>
          Continue reviewing
        </Button>
        <Button onClick={onConfirm} disabled={pending}>
          {pending ? "Submitting..." : "Submit exam"}
        </Button>
      </div>
    </div>
  );
}
