import type { PerformanceStatus } from "@/features/performance/types";

/** Presentation only — no metric is computed here (Phase 12A owns the numbers). */

export const STATUS_LABEL: Record<PerformanceStatus, string> = {
  strong: "Strong",
  average: "Average",
  needs_improvement: "Needs Improvement",
  insufficient_data: "Not Enough Data",
};

/** "72.5%" or a neutral dash — never "0%" for missing data. */
export function formatAccuracy(accuracy: number | null): string {
  return accuracy === null ? "—" : `${accuracy}%`;
}

export function accuracyLabel(name: string, accuracy: number | null): string {
  return accuracy === null ? `${name}: no quiz data yet` : `${name} quiz accuracy: ${accuracy} percent`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
