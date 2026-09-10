import type { QuizAttemptAnswer, QuizQuestion } from "@/types";

/**
 * The ONE quiz scoring algorithm (Phase 8, extracted in Phase 15 so practice
 * and exam submissions share it). Pure: questions with keys + one entry per
 * question (`null` = unanswered) → graded rows (answered only) and totals.
 * Out-of-range selections are treated as unanswered, never as correct.
 */
export interface GradedAnswers {
  readonly score: number;
  readonly answered: number;
  readonly incorrect: number;
  readonly unanswered: number;
  readonly total: number;
  /** 0–100, rounded; null when there are no questions. */
  readonly percentage: number | null;
  readonly graded: QuizAttemptAnswer[];
}

export function gradeAnswers(questions: readonly QuizQuestion[], answers: readonly (number | null)[]): GradedAnswers {
  const graded: QuizAttemptAnswer[] = [];
  let score = 0;
  questions.forEach((q, i) => {
    const selected = answers[i] ?? null;
    if (selected === null || !Number.isInteger(selected) || selected < 0 || selected >= q.options.length) return;
    const isCorrect = selected === q.correctAnswer;
    if (isCorrect) score++;
    graded.push({ question_index: i, selected_option: selected, is_correct: isCorrect });
  });
  const total = questions.length;
  return { score, answered: graded.length, incorrect: graded.length - score, unanswered: total - graded.length, total, percentage: total === 0 ? null : Math.round((score / total) * 100), graded };
}

/** Stored attempt rows → one entry per question (`null` = unanswered). */
export function answersFromGraded(graded: readonly QuizAttemptAnswer[], total: number): (number | null)[] {
  const out: (number | null)[] = Array(total).fill(null);
  for (const g of graded) if (g.question_index >= 0 && g.question_index < total) out[g.question_index] = g.selected_option;
  return out;
}
