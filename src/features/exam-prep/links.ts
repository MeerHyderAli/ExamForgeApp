/**
 * Destinations the workspace links to (Phase 14, re-based on the shared
 * Phase 17 helpers). Only parameters the target route validates are used:
 *  - /student-corner?subject=&module=  (parseResourceFilters)
 *  - /answers?subject=&module= [&saved=true] (answerLibraryParamsSchema + semester check)
 *  - /quiz?[mode=exam&]subject=&module= (validated against the user's tree)
 *  - /important-questions?subject=&module= (Phase 17)
 *  - /study-plan?subject=&module= (Phase 17 scoped planner)
 *  - /performance: no academic context → base route.
 */
import {
  answersHref as sharedAnswersHref,
  CONTEXT_ROUTES,
  examHref,
  examPrepHref,
  importantQuestionsHref,
  quizHref,
  studentCornerHref,
  studyPlanHref,
} from "@/lib/navigation/academic-context";

export const EXAM_PREP_PATH = CONTEXT_ROUTES.examPrep;
export { examHref, examPrepHref, importantQuestionsHref, quizHref, studentCornerHref, studyPlanHref };

export function answersHref(subjectId?: string | null, moduleId?: string | null): string {
  return sharedAnswersHref(subjectId, moduleId);
}
export function savedAnswersHref(subjectId?: string | null, moduleId?: string | null): string {
  return sharedAnswersHref(subjectId, moduleId, { saved: true });
}

export const SAVED_ANSWERS_HREF = "/answers?saved=true";
export const IMPORTANT_QUESTIONS_HREF = CONTEXT_ROUTES.importantQuestions;
export const QUIZ_HREF = CONTEXT_ROUTES.quiz;
export const PERFORMANCE_HREF = CONTEXT_ROUTES.performance;
export const STUDY_PLAN_HREF = CONTEXT_ROUTES.studyPlan;
