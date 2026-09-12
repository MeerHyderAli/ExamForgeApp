import { z } from "zod";

import { QUIZ_DIFFICULTIES, QUIZ_QUESTION_COUNTS } from "@/types";

/** Quiz configuration contract — client hints, server authoritative. */

const uuid = z.uuid("Please make a selection.");

export const quizConfigSchema = z.object({
  subjectId: uuid,
  moduleId: uuid,
  difficulty: z.enum(QUIZ_DIFFICULTIES, { error: "Please choose a difficulty." }),
  questionCount: z.union([z.literal(QUIZ_QUESTION_COUNTS[0]), z.literal(QUIZ_QUESTION_COUNTS[1])], {
    error: "Please choose 5 or 10 questions.",
  }),
});
export type QuizConfigInput = z.infer<typeof quizConfigSchema>;
export type QuizConfigField = keyof QuizConfigInput;
export type QuizConfigFieldErrors = Partial<Record<QuizConfigField, string>>;

/**
 * Submission payload: one entry per question index; `null` = unanswered.
 * Length is checked against the quiz on the server.
 */
export const quizSubmissionSchema = z.object({
  quizId: uuid,
  answers: z.array(z.number().int().min(0).max(3).nullable()).min(1).max(50),
});
export type QuizSubmissionInput = z.infer<typeof quizSubmissionSchema>;

export { QUIZ_DIFFICULTIES, QUIZ_QUESTION_COUNTS };
