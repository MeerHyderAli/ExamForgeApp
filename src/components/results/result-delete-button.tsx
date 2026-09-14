"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteAcademicResultAction } from "@/features/results/actions";

/** Explicit, version-aware destructive action for one private semester record. */
export function ResultDeleteButton({ resultId, version }: { resultId: string; version: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      let response: Awaited<ReturnType<typeof deleteAcademicResultAction>>;
      try {
        response = await deleteAcademicResultAction({ resultId, expectedVersion: version });
      } catch {
        response = { ok: false, message: "We couldn't delete this result. Please try again." };
      }
      if (response.ok) {
        setOpen(false);
        router.push("/results");
        router.refresh();
      } else {
        setError(response.message);
      }
    });
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden /> Delete
      </Button>
      {error ? <Alert variant="destructive" className="sm:max-w-md"><AlertTitle>Couldn&apos;t delete result</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this semester result?"
        description="This permanently removes this private record and its course facts. It does not affect your quizzes, study progress, readiness, or performance analytics."
        confirmLabel="Delete result"
        pending={pending}
        onConfirm={confirm}
      />
    </>
  );
}
