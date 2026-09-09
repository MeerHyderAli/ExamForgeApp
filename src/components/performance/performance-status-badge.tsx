import { CircleAlert, CircleCheck, CircleDashed, CircleMinus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { PerformanceStatus } from "@/features/performance/types";
import { cn } from "@/lib/utils";

import { STATUS_LABEL } from "./format";

const STYLE: Record<PerformanceStatus, { icon: typeof CircleCheck; className: string }> = {
  strong: { icon: CircleCheck, className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  average: { icon: CircleMinus, className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  needs_improvement: { icon: CircleAlert, className: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400" },
  insufficient_data: { icon: CircleDashed, className: "text-muted-foreground" },
};

/** Text + icon (not colour alone) for a Phase 12A status. */
export function PerformanceStatusBadge({ status, className }: { status: PerformanceStatus; className?: string }) {
  const { icon: Icon, className: tone } = STYLE[status];
  return (
    <Badge variant="outline" data-status={status} className={cn(tone, className)}>
      <Icon aria-hidden="true" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}
