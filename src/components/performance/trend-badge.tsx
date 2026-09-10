import { Badge } from "@/components/ui/badge";
import type { TrendDirection } from "@/features/performance/types";
import { cn } from "@/lib/utils";

import { TREND_GLYPH, TREND_LABEL } from "./trend-format";

const TONE: Record<TrendDirection, string> = {
  improving: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  declining: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  stable: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  insufficient_data: "text-muted-foreground",
};

export function TrendBadge({ trend, className }: { trend: TrendDirection; className?: string }) {
  return (
    <Badge variant="outline" data-trend={trend} className={cn(TONE[trend], className)}>
      <span aria-hidden="true">{TREND_GLYPH[trend]}</span>
      {TREND_LABEL[trend]}
    </Badge>
  );
}
