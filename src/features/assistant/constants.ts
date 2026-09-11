import { ASSISTANT_HISTORY_MAX_MESSAGES, ASSISTANT_INPUT_MESSAGE_MAX } from "@/lib/ai/schemas/assistant";

/**
 * Phase 20 — AI Learning Assistant limits and copy. Input/output bounds live
 * in `@/lib/ai` (shared with the request schema); everything here is about
 * how much trusted ExamForge context is assembled per turn.
 */

export const ASSISTANT_MESSAGE_MAX = ASSISTANT_INPUT_MESSAGE_MAX;
export const ASSISTANT_HISTORY_MAX = ASSISTANT_HISTORY_MAX_MESSAGES;

/** Study-plan tasks quoted in the context (highest priority first). */
export const ASSISTANT_CONTEXT_TASKS = 5;
/** Published Student Corner resources quoted (titles only). */
export const ASSISTANT_CONTEXT_RESOURCES = 6;
/** Official important questions quoted (text truncated per item). */
export const ASSISTANT_CONTEXT_IMPORTANT_QUESTIONS = 8;
export const ASSISTANT_CONTEXT_QUESTION_CHARS = 220;
/** Subjects summarised when no subject is selected. */
export const ASSISTANT_CONTEXT_SUBJECTS = 8;

/** Bulk-read limits reused from Exam Prep so no new query pattern is introduced. */
export { EXAM_PREP_IMPORTANT_QUESTIONS_LIMIT as ASSISTANT_IQ_READ_LIMIT, EXAM_PREP_RESOURCES_LIMIT as ASSISTANT_RESOURCE_READ_LIMIT } from "@/features/exam-prep/constants";

export const ASSISTANT_MESSAGES = {
  unavailable: "The assistant is temporarily unavailable. Please try again.",
} as const;

export const STARTER_PROMPTS = {
  none: ["Explain a VTU engineering concept I find difficult", "Help me plan my revision", "What should I study next?"],
  subject: ["What should I focus on in this subject?", "Explain the difficult topics in this subject", "Help me revise this subject"],
  module: ["Explain this module simply", "Give me an example", "Quiz me on this module"],
} as const;
