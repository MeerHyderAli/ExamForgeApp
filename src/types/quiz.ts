/**
 * Quiz types, mirroring the `quizzes` and `quiz_attempts` tables.
 */

export const QUIZ_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

export const QUIZ_QUESTION_COUNTS = [5, 10] as const;
export type QuizQuestionCount = (typeof QUIZ_QUESTION_COUNTS)[number];

/** A single multiple-choice question (exactly four options). */
export interface QuizQuestion {
  question: string;
  options: string[];
  /** Index (0-3) of the correct option. */
  correctAnswer: number;
  explanation: string;
  topic: string;
}

export interface QuizData {
  questions: QuizQuestion[];
}

export interface Quiz {
  id: string;
  user_id: string;
  subject_id: string | null;
  module_id: string | null;
  difficulty: QuizDifficulty;
  question_count: number;
  quiz_data: QuizData;
  created_at: string;
}

/** The student's answer to a single question, for attempt storage. */
export interface QuizAttemptAnswer {
  /** Zero-based index of the question in the quiz. */
  question_index: number;
  /** Zero-based index of the selected option. */
  selected_option: number;
  is_correct: boolean;
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  user_id: string;
  score: number;
  total_questions: number;
  answers: QuizAttemptAnswer[];
  completed_at: string;
}
