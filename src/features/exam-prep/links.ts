/**
 * Destinations the workspace links to. Only parameters the target route
 * actually validates are used (same rule as Phase 12B/12C):
 *  - /student-corner?subject=&module=  ✔ (parseResourceFilters)
 *  - /answers?saved=true | ?subject=&module= ✔ (answerLibraryParamsSchema)
 *  - /important-questions, /quiz, /performance, /study-plan: no URL filters → base route.
 */
export const EXAM_PREP_PATH = "/exam-prep";

export function examPrepHref(
  subjectId?: string | null,
  moduleId?: string | null,
): string {
  const p = new URLSearchParams();
  if (subjectId) p.set("subject", subjectId);
  if (subjectId && moduleId) p.set("module", moduleId);
  const s = p.toString();
  return s ? `${EXAM_PREP_PATH}?${s}` : EXAM_PREP_PATH;
}

export function studentCornerHref(
  subjectId?: string | null,
  moduleId?: string | null,
): string {
  const p = new URLSearchParams();
  if (subjectId) p.set("subject", subjectId);
  if (subjectId && moduleId) p.set("module", moduleId);
  const s = p.toString();
  return s ? `/student-corner?${s}` : "/student-corner";
}

export function answersHref(
  subjectId?: string | null,
  moduleId?: string | null,
): string {
  const p = new URLSearchParams();
  if (subjectId) p.set("subject", subjectId);
  if (subjectId && moduleId) p.set("module", moduleId);
  const s = p.toString();
  return s ? `/answers?${s}` : "/answers";
}

export const SAVED_ANSWERS_HREF = "/answers?saved=true";
export const IMPORTANT_QUESTIONS_HREF = "/important-questions";
export const QUIZ_HREF = "/quiz";
export const PERFORMANCE_HREF = "/performance";
export const STUDY_PLAN_HREF = "/study-plan";
