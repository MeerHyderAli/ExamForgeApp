import { RECOMMENDATION_CTA_LABEL, recommendationHref } from "@/features/performance/links";

import type { StudyTaskAction } from "./types";

/**
 * Task CTAs reuse the Phase 12B mapping: /quiz, /important-questions,
 * /answers?saved=true, /student-corner[?subject=]. Subject/module
 * pre-selection on /quiz and /important-questions is a documented,
 * deferred limitation — links go to the base route without pretending a
 * filter is applied.
 */
export function taskHref(action: StudyTaskAction, subjectId: string | null): string {
  return recommendationHref({ action, subjectId });
}

export const TASK_CTA_LABEL: Record<StudyTaskAction, string> = {
  practice_quiz: "Practice now",
  view_important_questions: "Review questions",
  review_answers: "Open saved answers",
  explore_subject: "Open resources",
};

export { RECOMMENDATION_CTA_LABEL };
