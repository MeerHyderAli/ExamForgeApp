import type { StudyRecommendation } from "./types";

/**
 * Maps a recommendation's `action` to an existing route (Phase 12B).
 * Only URL parameters the target route actually supports are used:
 *  - /quiz and /important-questions take no URL filters today → base route
 *  - /student-corner supports `?subject=` (validated server-side)
 *  - /answers?saved=true is the consolidated Saved view (Phase 11E)
 */
export function recommendationHref(rec: Pick<StudyRecommendation, "action" | "subjectId">): string {
  switch (rec.action) {
    case "practice_quiz":
      return "/quiz";
    case "view_important_questions":
      return "/important-questions";
    case "review_answers":
      return "/answers?saved=true";
    case "explore_subject":
      return rec.subjectId ? `/student-corner?subject=${encodeURIComponent(rec.subjectId)}` : "/student-corner";
  }
}

export const RECOMMENDATION_CTA_LABEL: Record<StudyRecommendation["action"], string> = {
  practice_quiz: "Practice quiz",
  view_important_questions: "View important questions",
  review_answers: "Review saved answers",
  explore_subject: "Explore resources",
};
