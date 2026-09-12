import { Badge, type BadgeVariant } from "@/components/ui/badge";
import {
  PROCESSING_STATUS_LABELS,
  type ProcessingStatus,
  PUBLICATION_STATUS_LABELS,
  type PublicationStatus,
} from "@/types";

/** Text + colour (never colour alone). Two independent badges: publication and processing. */
const PUBLICATION_STYLES: Record<PublicationStatus, BadgeVariant> = { draft: "warning", published: "success", archived: "muted" };

const PROCESSING_STYLES: Record<ProcessingStatus, BadgeVariant> = { pending: "info", processing: "discovery", ready: "success", failed: "danger", skipped: "muted" };

export function PublicationStatusBadge({ status }: { status: PublicationStatus }) {
  return (
    <Badge variant={PUBLICATION_STYLES[status]}>
      <span className="sr-only">Publication: </span>
      {PUBLICATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ProcessingStatusBadge({ status }: { status: ProcessingStatus }) {
  return (
    <Badge variant={PROCESSING_STYLES[status]}>
      <span className="sr-only">Processing: </span>
      {PROCESSING_STATUS_LABELS[status]}
    </Badge>
  );
}
