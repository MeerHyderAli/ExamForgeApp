import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  PROCESSING_STATUS_LABELS,
  type ProcessingStatus,
  PUBLICATION_STATUS_LABELS,
  type PublicationStatus,
} from "@/types";

/** Text + colour (never colour alone). Two independent badges: publication and processing. */
const PUBLICATION_STYLES: Record<PublicationStatus, string> = {
  draft: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
  published: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  archived: "border-transparent bg-muted text-muted-foreground",
};

const PROCESSING_STYLES: Record<ProcessingStatus, string> = {
  pending: "border-transparent bg-sky-500/15 text-sky-700 dark:text-sky-300",
  processing: "border-transparent bg-violet-500/15 text-violet-700 dark:text-violet-300",
  ready: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  failed: "border-transparent bg-destructive/15 text-destructive",
  skipped: "border-transparent bg-muted text-muted-foreground",
};

export function PublicationStatusBadge({ status }: { status: PublicationStatus }) {
  return (
    <Badge variant="outline" className={cn(PUBLICATION_STYLES[status])}>
      <span className="sr-only">Publication: </span>
      {PUBLICATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ProcessingStatusBadge({ status }: { status: ProcessingStatus }) {
  return (
    <Badge variant="outline" className={cn(PROCESSING_STYLES[status])}>
      <span className="sr-only">Processing: </span>
      {PROCESSING_STATUS_LABELS[status]}
    </Badge>
  );
}
