/**
 * AI answer types, mirroring the `generated_answers` and `saved_answers`
 * tables plus the shared answer options.
 */

export const ANSWER_MARKS = [2, 5, 10] as const;
export type AnswerMarks = (typeof ANSWER_MARKS)[number];

export const ANSWER_MODES = ["exam", "learn"] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];

export interface GeneratedAnswer {
  id: string;
  user_id: string;
  subject_id: string | null;
  module_id: string | null;
  question: string;
  answer: string;
  marks: AnswerMarks;
  mode: AnswerMode;
  created_at: string;
}

export interface SavedAnswer {
  id: string;
  user_id: string;
  generated_answer_id: string;
  created_at: string;
}

/** A saved answer joined with the generated answer it references. */
export type SavedAnswerWithDetails = SavedAnswer & {
  generated_answer: GeneratedAnswer;
};
