import { z } from "zod";

/**
 * Phase 20 — structured assistant reply. The model never supplies URLs:
 * it may only name a closed set of ExamForge actions (optionally pointing
 * at a module by number); the server maps them to canonical hrefs and
 * drops anything it cannot validate against the student's own subject tree.
 */

export const ASSISTANT_ACTION_KINDS = [
  "PRACTICE_SUBJECT",
  "PRACTICE_MODULE",
  "REVIEW_IMPORTANT_QUESTIONS",
  "OPEN_STUDY_PLAN",
  "OPEN_STUDENT_CORNER",
  "OPEN_EXAM_PREP",
  "VIEW_READINESS",
  "VIEW_PERFORMANCE",
] as const;
export type AssistantActionKind = (typeof ASSISTANT_ACTION_KINDS)[number];

/** Input bounds (client + server share these; this module has no server-only imports). */
export const ASSISTANT_INPUT_MESSAGE_MAX = 1500;
export const ASSISTANT_HISTORY_MAX_MESSAGES = 8;
export const ASSISTANT_HISTORY_MESSAGE_MAX = 3000;
export const ASSISTANT_CONTEXT_MAX = 12_000;

/** Output bound: model reply text. */
export const ASSISTANT_MESSAGE_MAX = 6_000;
export const ASSISTANT_MAX_ACTIONS = 4;

export const assistantResponseSchema = z.object({
  message: z.string().trim().min(1).max(ASSISTANT_MESSAGE_MAX),
  actions: z
    .array(
      z.object({
        kind: z.enum(ASSISTANT_ACTION_KINDS),
        /** Module number within the current subject (1-based); ignored when it does not exist. */
        moduleNumber: z.number().int().min(1).max(20).nullable().optional(),
      })
    )
    .max(ASSISTANT_MAX_ACTIONS)
    .default([]),
});

export type AssistantResponse = z.infer<typeof assistantResponseSchema>;

export const ASSISTANT_JSON_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: [...ASSISTANT_ACTION_KINDS] },
          moduleNumber: { type: ["integer", "null"] },
        },
        required: ["kind"],
      },
    },
  },
  required: ["message", "actions"],
} as const;
