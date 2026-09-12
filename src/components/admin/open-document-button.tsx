"use client";

import { useState, useTransition } from "react";
import { ExternalLink, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getDocumentUrlAction } from "@/features/admin/actions";

/** Requests a short-lived presigned URL and opens the file in a new tab. */
export function OpenDocumentButton({ documentId, fileName }: { documentId: string; fileName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Open ${fileName}`}
        title={error ?? "Open file"}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const r = await getDocumentUrlAction({ documentId });
            if (r.ok) window.open(r.url, "_blank", "noopener,noreferrer");
            else setError(r.message);
          })
        }
        disabled={pending}
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
      </Button>
      {error && <span role="alert" className="sr-only">{error}</span>}
    </>
  );
}
