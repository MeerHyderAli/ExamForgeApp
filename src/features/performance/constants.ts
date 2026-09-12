/**
 * Performance analytics thresholds (Phase 12A). Centralised so the
 * classification rules are documented in one place and covered by tests.
 */

/** accuracy ≥ this → "strong" */
export const PERFORMANCE_STRONG_THRESHOLD = 75;
/** accuracy ≥ this (and < strong) → "average"; below → "needs_improvement" */
export const PERFORMANCE_AVERAGE_THRESHOLD = 50;
/** Fewer graded questions than this → "insufficient_data" (never a label). */
export const MINIMUM_QUESTIONS_FOR_CLASSIFICATION = 5;

/** Accuracy is rounded to this many decimal places everywhere. */
export const ACCURACY_DECIMALS = 1;

export const MAX_RECOMMENDATIONS = 5;
/** Cap for "start_subject" suggestions so unstudied subjects don't flood the list. */
export const MAX_START_SUBJECT_RECOMMENDATIONS = 2;

export const ACTIVITY_WINDOW_7_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const ACTIVITY_WINDOW_30_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------- trends (13)

/** Supported trend windows in days (Phase 18 added 90). The URL param must be one of these. */
export const TREND_WINDOWS = [7, 30, 90] as const;
export const DEFAULT_TREND_WINDOW: TrendWindow = 30;
export type TrendWindow = (typeof TREND_WINDOWS)[number];
/** Bucket length per window: 7-day view → daily, 30/90-day views → weekly. */
export const TREND_BUCKET_DAYS: Record<TrendWindow, number> = { 7: 1, 30: 7, 90: 7 };
/** Longest history any trend needs: current + previous period of the largest window. */
export const TREND_MAX_HISTORY_DAYS = 2 * Math.max(...TREND_WINDOWS);
/** |Δ accuracy| in percentage points at/above which a trend is improving/declining. */
export const TREND_DELTA_THRESHOLD = 5;
/** Each compared period needs at least this many graded questions to classify a trend. */
export const TREND_MIN_QUESTIONS = 5;
/** Row cap of the Phase 12A source loader; at the cap history may be incomplete. */
export const PERFORMANCE_SOURCE_ROW_CAP = 5000;

