/** Study planner tuning (Phase 12C). Centralised; every rule references these. */

/** Maximum tasks in a generated plan. */
export const MAX_PLAN_TASKS = 10;
/** Cap per subject so one weak subject cannot fill the whole plan. */
export const MAX_TASKS_PER_SUBJECT = 4;
/** A module/subject with no activity for this long counts as "stale" (P3 instead of P4). */
export const STALE_ACTIVITY_DAYS = 14;
/** Limits for the supporting bulk reads (existing data-layer caps apply on top). */
export const IMPORTANT_QUESTIONS_FETCH_LIMIT = 500;
export const RESOURCES_FETCH_LIMIT = 200;
