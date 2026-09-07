import { z } from "zod";

/**
 * Quiz response schema. Matches `QuizData` in `src/types/quiz.ts` so a
 * validated response can be stored in `quizzes.quiz_data` as-is.
 */

export const quizQuestionSchema = z
  .object({
    question: z.string().trim().min(5).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).length(4),
    /** Index of the correct option (0–3). */
    correctAnswer: z.number().int().min(0).max(3),
    explanation: z.string().trim().min(5).max(2000),
    topic: z.string().trim().min(1).max(120),
  })
  .refine((q) => new Set(q.options.map((o) => o.toLowerCase())).size === 4, {
    message: "Options must be distinct",
    path: ["options"],
  });

export const quizResponseSchema = z.object({
  questions: z.array(quizQuestionSchema).min(1).max(50),
});

export type QuizResponse = z.infer<typeof quizResponseSchema>;

/** Build a schema that also enforces the exact requested question count. */
export function quizResponseSchemaFor(questionCount: number) {
  return quizResponseSchema.refine((r) => r.questions.length === questionCount, {
    message: `Expected exactly ${questionCount} questions`,
    path: ["questions"],
  });
}

export const QUIZ_JSON_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
          correctAnswer: { type: "integer", minimum: 0, maximum: 3 },
          explanation: { type: "string" },
          topic: { type: "string" },
        },
        required: ["question", "options", "correctAnswer", "explanation", "topic"],
      },
    },
  },
  required: ["questions"],
} as const;
