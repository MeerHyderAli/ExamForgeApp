import type { Tables, TablesInsert } from "./database";

/**
 * AI answer types, mirroring the `generated_answers` and `saved_answers`
 * tables plus the shared answer options.
 *
 * The allowed values below are also enforced by CHECK constraints in the
 * database (`generated_answers_marks_valid`, `generated_answers_mode_valid`).
 */

export const ANSWER_MARKS = [2, 5, 10] as const;
export type AnswerMarks = (typeof ANSWER_MARKS)[number];

export const ANSWER_MODES = ["exam", "learn"] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];

/** Exam answers carry marks (2/5/10); learn answers carry `null`. */
export type GeneratedAnswer = Omit<Tables<"generated_answers">, "marks" | "mode"> & {
  marks: AnswerMarks | null;
  mode: AnswerMode;
};

export type GeneratedAnswerInsert = Omit<
  TablesInsert<"generated_answers">,
  "id" | "created_at" | "marks" | "mode"
> & {
  marks: AnswerMarks | null;
  mode: AnswerMode;
};

export type SavedAnswer = Tables<"saved_answers">;

/** A saved answer joined with the generated answer it references. */
export type SavedAnswerWithDetails = SavedAnswer & {
  generated_answer: GeneratedAnswer;
};
