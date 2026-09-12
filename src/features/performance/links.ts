import { answersHref, importantQuestionsHref, quizHref, studentCornerHref } from "@/lib/navigation/academic-context";

import type { StudyRecommendation } from "./types";

/**
 * Maps a recommendation's `action` to an existing route. Phase 17: every
 * destination now validates `?subject=&module=` server-side, so the
 * recommendation's own subject/module (from the analytics DTO) is carried
 * along. `review_answers` stays the Saved view (Phase 11E).
 */
export function recommendationHref(rec: Pick<StudyRecommendation, "action" | "subjectId"> & { moduleId?: string | null }): string {
  const s = rec.subjectId;
  const m = rec.moduleId ?? null;
  switch (rec.action) {
    case "practice_quiz":
      return quizHref(s, m);
    case "view_important_questions":
      return importantQuestionsHref(s, m);
    case "review_answers":
      return answersHref(s, m, { saved: true });
    case "explore_subject":
      return studentCornerHref(s, m);
  }
}

export const RECOMMENDATION_CTA_LABEL: Record<StudyRecommendation["action"], string> = {
  practice_quiz: "Practice quiz",
  view_important_questions: "View important questions",
  review_answers: "Review saved answers",
  explore_subject: "Explore resources",
};
