/** Phase 14 — Exam preparation workspace. Bounded reads reuse existing caps. */

/** Same cap the study planner uses for published important questions (Phase 12C). */
export const EXAM_PREP_IMPORTANT_QUESTIONS_LIMIT = 500;
/** Same cap Student Corner / the planner use for published resources. */
export const EXAM_PREP_RESOURCES_LIMIT = 200;
/** Resources rendered per group before "See all in Student Corner". */
export const EXAM_PREP_RESOURCES_PER_GROUP = 6;
/** Trend window shown in the workspace (Phase 13 window; 30d is the default there too). */
export const EXAM_PREP_TREND_WINDOW = 30 as const;
