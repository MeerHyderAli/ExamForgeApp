import { MINIMUM_QUESTIONS_FOR_CLASSIFICATION, PERFORMANCE_AVERAGE_THRESHOLD, PERFORMANCE_STRONG_THRESHOLD, TREND_DELTA_THRESHOLD } from "@/features/performance/constants";

/**
 * Exam readiness thresholds (Phase 19). Every number is re-exported from the
 * Performance layer so readiness can never disagree with the analytics the
 * student already sees. Only the coverage rule is new — and it is 100 %.
 */

/** Fewer completed questions than this → INSUFFICIENT_DATA (Phase 12A rule). */
export const READINESS_MIN_QUESTIONS = MINIMUM_QUESTIONS_FOR_CLASSIFICATION; // 5
/** Subject accuracy at/above this is "strong" (Phase 12A). */
export const READINESS_STRONG_ACCURACY = PERFORMANCE_STRONG_THRESHOLD; // 75
/** Subject accuracy below this is "needs_improvement" (Phase 12A). */
export const READINESS_WEAK_ACCURACY = PERFORMANCE_AVERAGE_THRESHOLD; // 50
/** READY requires every current-semester module to have a completed quiz. */
export const READINESS_MIN_COVERAGE_PERCENT = 100;
/** A 30-day "declining" subject trend (Phase 13, |Δ| ≥ this) blocks READY. */
export const READINESS_DECLINE_THRESHOLD = TREND_DELTA_THRESHOLD; // 5 pp
/** Recent-trend window reused from Phase 13. */
export const READINESS_TREND_WINDOW = 30 as const;

export const READINESS_STATUSES = ["NEEDS_REVISION", "INSUFFICIENT_DATA", "NOT_STARTED", "BUILDING", "ALMOST_READY", "READY"] as const;
export type ReadinessStatus = (typeof READINESS_STATUSES)[number];

/** Risk-first ordering used for the page and the overview (lower = shown first). */
export const READINESS_ORDER: Record<ReadinessStatus, number> = { NEEDS_REVISION: 0, INSUFFICIENT_DATA: 1, NOT_STARTED: 2, BUILDING: 3, ALMOST_READY: 4, READY: 5 };

export const READINESS_LABEL: Record<ReadinessStatus, string> = {
  READY: "Ready",
  ALMOST_READY: "Almost ready",
  NEEDS_REVISION: "Needs revision",
  BUILDING: "Building",
  INSUFFICIENT_DATA: "Insufficient data",
  NOT_STARTED: "Not started",
};

export const READINESS_DEFINITION: Record<ReadinessStatus, string> = {
  READY: `Strong quiz accuracy (${READINESS_STRONG_ACCURACY}% or more), every module practised and no module needing improvement.`,
  ALMOST_READY: "Strong accuracy, but some modules are not practised yet or accuracy has declined recently.",
  NEEDS_REVISION: "At least one module (or the subject overall) is below the improvement threshold.",
  BUILDING: "Preparation is underway; accuracy is moderate so far.",
  INSUFFICIENT_DATA: `Fewer than ${READINESS_MIN_QUESTIONS} completed quiz questions — not enough evidence to judge.`,
  NOT_STARTED: "No completed quiz in this subject yet.",
};

export const READINESS_MESSAGES = {
  unavailable: "We couldn't load your exam readiness right now. Please try again.",
} as const;
