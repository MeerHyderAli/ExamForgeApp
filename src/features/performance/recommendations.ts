import { MAX_RECOMMENDATIONS, MAX_START_SUBJECT_RECOMMENDATIONS } from "./constants";
import type { ModulePerformance, PerformanceOverview, StudyRecommendation, SubjectPerformance } from "./types";

/**
 * Deterministic study recommendations (Phase 12A). No AI, no randomness.
 *
 * Priority (1 = highest):
 *   1 weak modules (needs_improvement), lowest accuracy first
 *   2 weak subjects whose weak modules were NOT already recommended
 *   3 unstudied subjects (0 attempts) — at most MAX_START_SUBJECT_RECOMMENDATIONS
 *   4 review saved answers (savedAnswers > 0)
 *   5 start studying (no attempts AND no answers at all)
 * Then de-duplicated by (type, subject, module), capped at MAX_RECOMMENDATIONS.
 */
export function generateStudyRecommendations(overview: PerformanceOverview, subjects: readonly SubjectPerformance[], modules: readonly ModulePerformance[]): StudyRecommendation[] {
  const out: StudyRecommendation[] = [];

  // Rule 5 first because it short-circuits everything else.
  if (overview.totalQuizAttempts === 0 && overview.answersGenerated === 0) {
    const first = subjects[0] ?? null;
    out.push({
      id: "start_studying",
      type: "start_subject",
      priority: 1,
      title: "Start studying",
      description: first ? `You haven't generated any answers or taken a quiz yet. ${first.subjectName} is a good place to begin.` : "You haven't generated any answers or taken a quiz yet.",
      subjectId: first?.subjectId ?? null,
      moduleId: null,
      action: "explore_subject",
    });
    return out;
  }

  // Rule 1 — weak modules
  const weakModules = modules
    .filter((m) => m.status === "needs_improvement")
    .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0) || b.questionsAttempted - a.questionsAttempted || a.moduleName.localeCompare(b.moduleName));
  const coveredSubjects = new Set<string>();
  for (const m of weakModules) {
    coveredSubjects.add(m.subjectId);
    out.push({
      id: `weak_module:${m.moduleId}`,
      type: "weak_module",
      priority: 1,
      title: `Practice Module ${m.moduleNumber ?? "?"} — ${m.subjectName}`,
      description: `${m.moduleName}: your current quiz accuracy is ${fmt(m.accuracy)} over ${m.questionsAttempted} questions. A focused quiz will help.`,
      subjectId: m.subjectId,
      moduleId: m.moduleId,
      action: "practice_quiz",
    });
  }

  // Rule 2 — weak subjects not already covered by a module recommendation
  for (const s of subjects.filter((s) => s.status === "needs_improvement" && !coveredSubjects.has(s.subjectId)).sort(byAccuracyAsc)) {
    out.push({
      id: `weak_subject:${s.subjectId}`,
      type: "weak_subject",
      priority: 2,
      title: `Review ${s.subjectName}`,
      description: `Your quiz accuracy in ${s.subjectName} is ${fmt(s.accuracy)} over ${s.questionsAttempted} questions. Revisit the important questions before your next quiz.`,
      subjectId: s.subjectId,
      moduleId: null,
      action: "view_important_questions",
    });
  }

  // Rule 3 — unstudied subjects (academic order), capped
  for (const s of subjects.filter((s) => s.attempts === 0).slice(0, MAX_START_SUBJECT_RECOMMENDATIONS)) {
    out.push({
      id: `start_subject:${s.subjectId}`,
      type: "start_subject",
      priority: 3,
      title: `Start practising ${s.subjectName}`,
      description: `You haven't taken a quiz in ${s.subjectName} yet. A short quiz will show where to focus.`,
      subjectId: s.subjectId,
      moduleId: null,
      action: "practice_quiz",
    });
  }

  // Rule 4 — saved answers
  if (overview.savedAnswers > 0) {
    out.push({
      id: "review_saved_answers",
      type: "review_saved_answers",
      priority: 4,
      title: "Review your saved answers",
      description: `You have ${overview.savedAnswers} saved ${overview.savedAnswers === 1 ? "answer" : "answers"}. Re-reading them is a quick revision session.`,
      subjectId: null,
      moduleId: null,
      action: "review_answers",
    });
  }

  // Encourage continued practice when everything classified is fine.
  if (out.length === 0 && subjects.some((s) => s.status === "strong" || s.status === "average")) {
    out.push({
      id: "continue_practice",
      type: "continue_practice",
      priority: 5,
      title: "Keep practising",
      description: `Your overall quiz accuracy is ${fmt(overview.overallAccuracy)}. Regular quizzes keep it there.`,
      subjectId: null,
      moduleId: null,
      action: "practice_quiz",
    });
  }

  const seen = new Set<string>();
  return out
    .filter((r) => {
      const key = `${r.type}|${r.subjectId ?? ""}|${r.moduleId ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.priority - b.priority)
    .slice(0, MAX_RECOMMENDATIONS);
}

const byAccuracyAsc = (a: SubjectPerformance, b: SubjectPerformance) => (a.accuracy ?? 0) - (b.accuracy ?? 0) || b.questionsAttempted - a.questionsAttempted || a.subjectName.localeCompare(b.subjectName);
const fmt = (accuracy: number | null) => (accuracy === null ? "not yet measured" : `${accuracy}%`);
