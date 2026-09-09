import type { PerformanceStatus } from "@/features/performance/types";
import { cn } from "@/lib/utils";

import { accuracyLabel } from "./format";

const TONE: Record<PerformanceStatus, string> = {
  strong: "bg-emerald-500",
  average: "bg-amber-500",
  needs_improvement: "bg-rose-500",
  insufficient_data: "bg-muted-foreground/40",
};

/**
 * Horizontal accuracy indicator. With `accuracy === null` it renders a neutral
 * empty track (no progressbar semantics, no 0 %) so missing data is never
 * shown as poor performance.
 */
export function AccuracyBar({ name, accuracy, status, className }: { name: string; accuracy: number | null; status: PerformanceStatus; className?: string }) {
  if (accuracy === null) {
    return <div aria-label={accuracyLabel(name, null)} role="img" className={cn("bg-muted h-2 w-full rounded-full border border-dashed", className)} />;
  }
  const clamped = Math.min(100, Math.max(0, accuracy));
  return (
    <div
      role="progressbar"
      aria-label={accuracyLabel(name, accuracy)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className={cn("bg-muted h-2 w-full overflow-hidden rounded-full", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-300", TONE[status])} style={{ width: `${clamped}%` }} />
    </div>
  );
}
