import { z } from "zod";

import { QUIZ_DIFFICULTIES, QUIZ_QUESTION_COUNTS } from "@/types";

/**
 * Exam-mode contracts (Phase 15). Question counts are the SAME set the
 * generator is validated for (`QUIZ_QUESTION_COUNTS`) — nothing larger is
 * promised. Scope is one module (quizzes require a module).
 */
const uuid = z.uuid("Please make a selection.");

export const examConfigSchema = z.object({
  subjectId: uuid,
  moduleId: uuid,
  difficulty: z.enum(QUIZ_DIFFICULTIES, { error: "Please choose a difficulty." }),
  questionCount: z.union([z.literal(QUIZ_QUESTION_COUNTS[0]), z.literal(QUIZ_QUESTION_COUNTS[1])], {
    error: "Please choose 5 or 10 questions.",
  }),
});
export type ExamConfigInput = z.infer<typeof examConfigSchema>;

export const examAnswerSchema = z.object({
  attemptId: uuid,
  questionIndex: z.number().int().min(0).max(49),
  /** null clears the answer. */
  selected: z.number().int().min(0).max(3).nullable(),
});
export type ExamAnswerInput = z.infer<typeof examAnswerSchema>;

export const examSubmitSchema = z.object({
  attemptId: uuid,
  /** Optional final snapshot (one entry per question); ignored after expiry. */
  answers: z.array(z.number().int().min(0).max(3).nullable()).min(1).max(50).optional(),
});
export type ExamSubmitInput = z.infer<typeof examSubmitSchema>;

/** Fixed time budget per question; the attempt's `created_at` is the trusted start. */
export const EXAM_SECONDS_PER_QUESTION = 90;
/** Late submissions inside the grace window are still accepted with the client's final answers. */
export const EXAM_GRACE_SECONDS = 15;

export function examDurationSeconds(questionCount: number): number {
  return questionCount * EXAM_SECONDS_PER_QUESTION;
}
