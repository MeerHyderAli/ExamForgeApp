import { CircleAlert, CircleCheck, CircleDashed, CircleDot, CircleMinus, CirclePlay } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { READINESS_LABEL, type ReadinessStatus } from "@/features/readiness/constants";
import { cn } from "@/lib/utils";

const STYLE: Record<ReadinessStatus, { icon: typeof CircleCheck; className: string }> = {
  READY: { icon: CircleCheck, className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  ALMOST_READY: { icon: CircleDot, className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  NEEDS_REVISION: { icon: CircleAlert, className: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400" },
  BUILDING: { icon: CircleMinus, className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  INSUFFICIENT_DATA: { icon: CircleDashed, className: "text-muted-foreground" },
  NOT_STARTED: { icon: CirclePlay, className: "text-muted-foreground" },
};

/** Text + icon (never colour alone) for a readiness status. */
export function ReadinessStatusBadge({ status, className }: { status: ReadinessStatus; className?: string }) {
  const { icon: Icon, className: tone } = STYLE[status];
  return (
    <Badge variant="outline" data-readiness={status} className={cn(tone, className)}>
      <Icon aria-hidden="true" />
      {READINESS_LABEL[status]}
    </Badge>
  );
}
