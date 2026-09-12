import { z } from "zod";

import { IMPORTANT_QUESTION_MARKS, IMPORTANT_QUESTION_MAX_LENGTH, IMPORTANT_QUESTION_PRIORITIES } from "@/types/important-question";

/**
 * Important-question generation response (Phase 11C). Deliberately NOT
 * shared with the quiz schema. The model addresses modules by their
 * NUMBER (1..n as listed in the prompt); the feature core resolves numbers
 * to real module ids and rejects anything outside the subject.
 */

export const generatedQuestionSchema = z.object({
  question: z.string().trim().min(10).max(IMPORTANT_QUESTION_MAX_LENGTH),
  marks: z
    .number()
    .int()
    .nullable()
    .transform((m) => (m !== null && (IMPORTANT_QUESTION_MARKS as readonly number[]).includes(m) ? m : null)),
  priority: z.enum(IMPORTANT_QUESTION_PRIORITIES),
  /** Internal 0–100 self-assessment of source support. Never an exam probability. */
  confidence: z.number().int().min(0).max(100).nullable(),
  /** One-sentence evidence summary (e.g. "Asked in Dec 2023 and Jun 2024; core syllabus topic"). */
  evidence: z.string().trim().max(300).nullable().optional().transform((v) => (v ? v : null)),
});

export const generatedModuleSchema = z.object({
  module_number: z.number().int().min(1).max(20),
  questions: z.array(generatedQuestionSchema).max(40),
});

export const importantQuestionsResponseSchema = z.object({
  analysis_summary: z.string().trim().max(1500),
  modules: z.array(generatedModuleSchema).min(1).max(20),
});

export type ImportantQuestionsResponse = z.infer<typeof importantQuestionsResponseSchema>;
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export const IMPORTANT_QUESTIONS_JSON_SCHEMA = {
  type: "object",
  properties: {
    analysis_summary: { type: "string" },
    modules: {
      type: "array",
      items: {
        type: "object",
        properties: {
          module_number: { type: "integer", minimum: 1 },
          questions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question: { type: "string" },
                marks: { type: ["integer", "null"] },
                priority: { type: "string", enum: [...IMPORTANT_QUESTION_PRIORITIES] },
                confidence: { type: ["integer", "null"], minimum: 0, maximum: 100 },
                evidence: { type: ["string", "null"] },
              },
              required: ["question", "marks", "priority", "confidence"],
            },
          },
        },
        required: ["module_number", "questions"],
      },
    },
  },
  required: ["analysis_summary", "modules"],
} as const;
