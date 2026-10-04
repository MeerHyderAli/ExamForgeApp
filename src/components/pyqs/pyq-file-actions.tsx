"use client";

import { useState, useTransition } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getMyPyqFileUrlAction } from "@/features/pyqs/actions";

export function PyqFileActions({ fileId, label }: { fileId: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"preview" | "download" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = (next: "preview" | "download") => {
    setError(null);
    setMode(next);
    const win = next === "preview" ? window.open("", "_blank", "noopener") : null;
    startTransition(async () => {
      try {
        const result = await getMyPyqFileUrlAction({ fileId, disposition: next === "download" ? "download" : "inline" });
        if (!result.ok) {
          win?.close();
          setError(result.message);
          return;
        }
        if (next === "preview") {
          if (win) win.location.href = result.url;
          else window.open(result.url, "_blank", "noopener");
        } else {
          const a = document.createElement("a");
          a.href = result.url;
          a.download = "";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch {
        win?.close();
        setError("Could not open this question paper right now. Please try again.");
      } finally {
        setMode(null);
      }
    });
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => open("preview")} aria-label={`Preview question paper: ${label}`}>
          {mode === "preview" ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
          {mode === "preview" ? "Opening…" : "Preview"}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => open("download")} aria-label={`Download question paper: ${label}`}>
          {mode === "download" ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          {mode === "download" ? "Downloading…" : "Download"}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-danger-text min-h-4 text-xs">
        {error ?? (pending ? `Preparing ${label}` : "")}
      </p>
    </div>
  );
}
