import { CircleAlert, CircleCheck, CircleDashed, CircleMinus } from "lucide-react";

import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { PerformanceStatus } from "@/features/performance/types";
import { cn } from "@/lib/utils";

import { STATUS_LABEL } from "./format";

const STYLE: Record<PerformanceStatus, { icon: typeof CircleCheck; variant: BadgeVariant }> = {
  strong: { icon: CircleCheck, variant: "success" },
  average: { icon: CircleMinus, variant: "warning" },
  needs_improvement: { icon: CircleAlert, variant: "danger" },
  insufficient_data: { icon: CircleDashed, variant: "muted" },
};

/** Text + icon (not colour alone) for a Phase 12A status. */
export function PerformanceStatusBadge({ status, className }: { status: PerformanceStatus; className?: string }) {
  const { icon: Icon, variant } = STYLE[status];
  return (
    <Badge variant={variant} data-status={status} className={cn(className)}>
      <Icon aria-hidden="true" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}
