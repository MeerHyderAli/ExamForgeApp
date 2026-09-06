import type { Tables, TablesInsert } from "./database";

/**
 * Quiz types, mirroring the `quizzes` and `quiz_attempts` tables.
 *
 * `difficulty` and `question_count` are also enforced by CHECK constraints
 * in the database; the JSON columns are narrowed here from the loose `Json`.
 */

export const QUIZ_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

export const QUIZ_QUESTION_COUNTS = [5, 10] as const;
export type QuizQuestionCount = (typeof QUIZ_QUESTION_COUNTS)[number];

/** A single multiple-choice question (exactly four options). */
// NOTE: the JSON shapes are `type` aliases (not interfaces) so they are
// structurally assignable to the `Json` column type when inserting.
export type QuizQuestion = {
  question: string;
  options: string[];
  /** Index (0-3) of the correct option. */
  correctAnswer: number;
  explanation: string;
  topic: string;
};

export type QuizData = {
  questions: QuizQuestion[];
};

export type Quiz = Omit<Tables<"quizzes">, "difficulty" | "quiz_data"> & {
  difficulty: QuizDifficulty;
  quiz_data: QuizData;
};

export type QuizInsert = Omit<
  TablesInsert<"quizzes">,
  "id" | "created_at" | "difficulty" | "quiz_data"
> & {
  difficulty: QuizDifficulty;
  quiz_data: QuizData;
};

/** The student's answer to a single question, for attempt storage. */
export type QuizAttemptAnswer = {
  /** Zero-based index of the question in the quiz. */
  question_index: number;
  /** Zero-based index of the selected option. */
  selected_option: number;
  is_correct: boolean;
};

export type QuizAttempt = Omit<Tables<"quiz_attempts">, "answers"> & {
  answers: QuizAttemptAnswer[];
};
