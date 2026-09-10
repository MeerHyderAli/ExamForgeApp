import { RECOMMENDATION_CTA_LABEL, recommendationHref } from "@/features/performance/links";

import type { StudyTaskAction } from "./types";

/**
 * Task CTAs reuse the Phase 12B mapping. Phase 17: subject AND module are
 * carried to /quiz, /important-questions, /answers?saved=true and
 * /student-corner — each destination validates them against the session's
 * own subject tree before applying them as a filter/preselection.
 */
export function taskHref(action: StudyTaskAction, subjectId: string | null, moduleId: string | null = null): string {
  return recommendationHref({ action, subjectId, moduleId });
}

export const TASK_CTA_LABEL: Record<StudyTaskAction, string> = {
  practice_quiz: "Practice now",
  view_important_questions: "Review questions",
  review_answers: "Open saved answers",
  explore_subject: "Open resources",
};

export { RECOMMENDATION_CTA_LABEL };
