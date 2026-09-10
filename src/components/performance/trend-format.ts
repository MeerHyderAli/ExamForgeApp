import type { TrendDirection } from "@/features/performance/types";

/** Presentation only — every number comes from the trend DTO. */

export const TREND_LABEL: Record<TrendDirection, string> = {
  improving: "Improving",
  declining: "Declining",
  stable: "Stable",
  insufficient_data: "Insufficient data",
};

/** Arrow glyph paired with the text label (never colour-only). */
export const TREND_GLYPH: Record<TrendDirection, string> = { improving: "↑", declining: "↓", stable: "→", insufficient_data: "·" };

export function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta} pp`;
}

export function formatCountDelta(current: number, previous: number): string {
  const d = current - previous;
  if (d === 0) return "no change";
  return `${d > 0 ? "↑" : "↓"} ${Math.abs(d)} from previous period`;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
