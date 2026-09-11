import { CircleAlert, CircleCheck, CircleDashed, CircleDot, CircleMinus, CirclePlay } from "lucide-react";

import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { READINESS_LABEL, type ReadinessStatus } from "@/features/readiness/constants";
import { cn } from "@/lib/utils";

const STYLE: Record<ReadinessStatus, { icon: typeof CircleCheck; variant: BadgeVariant }> = {
  READY: { icon: CircleCheck, variant: "success" },
  ALMOST_READY: { icon: CircleDot, variant: "info" },
  NEEDS_REVISION: { icon: CircleAlert, variant: "danger" },
  BUILDING: { icon: CircleMinus, variant: "warning" },
  INSUFFICIENT_DATA: { icon: CircleDashed, variant: "muted" },
  NOT_STARTED: { icon: CirclePlay, variant: "muted" },
};

/** Text + icon (never colour alone) for a readiness status. */
export function ReadinessStatusBadge({ status, className }: { status: ReadinessStatus; className?: string }) {
  const { icon: Icon, variant } = STYLE[status];
  return (
    <Badge variant={variant} data-readiness={status} className={cn(className)}>
      <Icon aria-hidden="true" />
      {READINESS_LABEL[status]}
    </Badge>
  );
}
