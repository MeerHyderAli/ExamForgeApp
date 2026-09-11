import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { TrendDirection } from "@/features/performance/types";
import { cn } from "@/lib/utils";

import { TREND_GLYPH, TREND_LABEL } from "./trend-format";

const TONE: Record<TrendDirection, BadgeVariant> = { improving: "success", declining: "warning", stable: "info", insufficient_data: "muted" };

export function TrendBadge({ trend, className }: { trend: TrendDirection; className?: string }) {
  return (
    <Badge variant={TONE[trend]} data-trend={trend} className={cn(className)}>
      <span aria-hidden="true">{TREND_GLYPH[trend]}</span>
      {TREND_LABEL[trend]}
    </Badge>
  );
}
