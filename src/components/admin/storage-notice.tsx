import { AlertTriangle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { StorageStatus } from "@/lib/storage";

/**
 * Explains why uploads are disabled. Variable NAMES only — never values.
 * Listing existing metadata never depends on this (Supabase ≠ R2).
 */
export function StorageNotice({ status }: { status: StorageStatus }) {
  if (status.state === "ready") return null;
  return (
    <Alert variant={status.state === "misconfigured" ? "destructive" : "default"}>
      <AlertTriangle aria-hidden />
      <AlertTitle>
        {status.state === "misconfigured" ? "Document storage is partially configured." : "Document storage is not configured."}
      </AlertTitle>
      <AlertDescription>
        {status.state === "misconfigured"
          ? `Some Cloudflare R2 variables are missing or invalid (${status.problems.join(", ")}). Uploads and deletions are disabled until they are fixed; existing documents are still listed.`
          : "Configure Cloudflare R2 environment variables to enable document uploads. Existing documents are still listed."}
      </AlertDescription>
    </Alert>
  );
}
