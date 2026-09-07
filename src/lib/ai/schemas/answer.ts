import { z } from "zod";

import { ANSWER_MARKS } from "@/types";

/**
 * Structured answer responses. Both modes share a base; exam mode adds a
 * self-reported marks coverage estimate.
 *
 * `content` is Markdown. Length caps are generous safety limits (the DB
 * `text` column is unbounded, but we don't want 1 MB responses).
 */

const CONTENT_MAX = 20_000;

const baseAnswer = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(20).max(CONTENT_MAX),
  keyPoints: z.array(z.string().trim().min(1).max(300)).min(1).max(12),
});

export const examAnswerResponseSchema = baseAnswer.extend({
  /** Model's own estimate of how fully the answer covers the marks (0–1). */
  estimatedMarksCoverage: z.number().min(0).max(1).default(1),
});

export const learnAnswerResponseSchema = baseAnswer.extend({
  /** One-line takeaway, shown at the end of learn-mode answers. */
  summary: z.string().trim().min(1).max(500),
});

export type ExamAnswerResponse = z.infer<typeof examAnswerResponseSchema>;
export type LearnAnswerResponse = z.infer<typeof learnAnswerResponseSchema>;

/** JSON Schema hints for providers that support constrained output. */
export const EXAM_ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    content: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" } },
    estimatedMarksCoverage: { type: "number" },
  },
  required: ["title", "content", "keyPoints", "estimatedMarksCoverage"],
} as const;

export const LEARN_ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    content: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["title", "content", "keyPoints", "summary"],
} as const;

export { ANSWER_MARKS };
