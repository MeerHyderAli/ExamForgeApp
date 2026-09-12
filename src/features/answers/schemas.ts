import { z } from "zod";

import { ANSWER_MARKS, ANSWER_MODES } from "@/types";

/**
 * Ask AI form contract — shared by the client (UX hints) and the server
 * action (authoritative). Keep in sync with the database CHECKs.
 */

export const QUESTION_MIN = 10;
export const QUESTION_MAX = 2000;

const uuid = z.uuid("Please make a selection.");

export const questionSchema = z
  .string()
  .trim()
  .min(QUESTION_MIN, `Please enter at least ${QUESTION_MIN} characters.`)
  .max(QUESTION_MAX, `Please keep your question under ${QUESTION_MAX} characters.`);

export const askSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal(ANSWER_MODES[0]), // exam
    marks: z.union([z.literal(2), z.literal(5), z.literal(10)], {
      error: "Please choose 2, 5 or 10 marks.",
    }),
    subjectId: uuid,
    moduleId: uuid,
    question: questionSchema,
  }),
  z.object({
    mode: z.literal(ANSWER_MODES[1]), // learn
    // Learn mode never carries marks; anything sent is ignored.
    marks: z.unknown().optional(),
    subjectId: uuid,
    moduleId: uuid,
    question: questionSchema,
  }),
]);

export type AskInput = z.infer<typeof askSchema>;
export type AskField = "mode" | "marks" | "subjectId" | "moduleId" | "question";
export type AskFieldErrors = Partial<Record<AskField, string>>;

/** Client-side helper for the character counter / disabled CTA. */
export function questionProblem(text: string): string | null {
  const r = questionSchema.safeParse(text);
  return r.success ? null : (r.error.issues[0]?.message ?? "Please enter a valid question.");
}

export { ANSWER_MARKS, ANSWER_MODES };
