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
