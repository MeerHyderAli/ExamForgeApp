import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DOCUMENT_STATUS_LABELS, type DocumentStatus } from "@/types";

/** Text + colour (never colour alone) for processing status. */
const STYLES: Record<DocumentStatus, string> = {
  uploaded: "border-transparent bg-sky-500/15 text-sky-700 dark:text-sky-300",
  extracting: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
  extracted: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
  analyzing: "border-transparent bg-violet-500/15 text-violet-700 dark:text-violet-300",
  processed: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  failed: "border-transparent bg-destructive/15 text-destructive",
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  return (
    <Badge variant="outline" className={cn(STYLES[status])}>
      <span className="sr-only">Status: </span>
      {DOCUMENT_STATUS_LABELS[status]}
    </Badge>
  );
}
