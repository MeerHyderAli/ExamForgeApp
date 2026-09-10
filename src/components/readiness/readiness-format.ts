import type { ModuleReadinessState } from "@/features/readiness/types";

/** Presentation labels for module states (Phase 12A statuses + not_attempted). */
export const MODULE_STATE_LABEL: Record<ModuleReadinessState, string> = {
  strong: "Strong",
  average: "Average",
  needs_improvement: "Needs revision",
  insufficient_data: "Too little data",
  not_attempted: "Not attempted",
};

export const formatAccuracy = (a: number | null) => (a === null ? "—" : `${a}%`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
