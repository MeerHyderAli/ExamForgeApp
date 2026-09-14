import "server-only";

import { z } from "zod";

import { ANSWER_MARKS, ANSWER_MODES, QUIZ_DIFFICULTIES } from "@/types";

import { AIConfigurationError, AIError } from "./errors";
import { getAiRuntime, type AiRuntime } from "./factory";
import { buildAssistantPrompt } from "./prompts/assistant";
import { buildExamPrompt } from "./prompts/exam";
import { buildLearnPrompt } from "./prompts/learn";
import { buildImportantQuestionsPrompt } from "./prompts/important-questions";
import { buildQuizPrompt } from "./prompts/quiz";
import {
  EXAM_ANSWER_JSON_SCHEMA,
  LEARN_ANSWER_JSON_SCHEMA,
  examAnswerResponseSchema,
  learnAnswerResponseSchema,
} from "./schemas/answer";
import { ASSISTANT_CONTEXT_MAX, ASSISTANT_HISTORY_MAX_MESSAGES, ASSISTANT_HISTORY_MESSAGE_MAX, ASSISTANT_INPUT_MESSAGE_MAX, ASSISTANT_JSON_SCHEMA, assistantResponseSchema } from "./schemas/assistant";
import { IMPORTANT_QUESTIONS_JSON_SCHEMA, importantQuestionsResponseSchema } from "./schemas/important-questions";
import { QUIZ_JSON_SCHEMA, quizResponseSchemaFor } from "./schemas/quiz";
import type {
  AnswerRequest,
  AssistantRequest,
  AssistantResponse,
  AiResult,
  ExamAnswerResponse,
  ImportantQuestionsRequest,
  ImportantQuestionsResponse,
  LearnAnswerResponse,
  QuizRequest,
  QuizResponse,
} from "./types";

/**
 * Public server-side AI API. Feature code should import ONLY from here
 * (plus `./errors` for `instanceof` checks and `./types` for types).
 */

export * from "./errors";
export type * from "./types";
export { getAiConfig, describeAiConfig } from "./config";
export { checkAiUsage, recordAiUsage, recordAiUsageStatus, type AiUsageStatus } from "./usage";
export { IMPORTANT_QUESTIONS_PROMPT_VERSION } from "./prompts/important-questions";
export { ASSISTANT_ACTION_KINDS, type AssistantActionKind } from "./schemas/assistant";

const contextSchema = z.object({
  scheme: z.string().trim().max(50).optional(),
  branch: z.string().trim().max(100).optional(),
  semester: z.number().int().min(1).max(8).optional(),
  subject: z.string().trim().min(1).max(200),
  module: z.string().trim().min(1).max(200),
});

const marksSchema = z.union(
  ANSWER_MARKS.map((m) => z.literal(m)) as [z.ZodLiteral<2>, z.ZodLiteral<5>, z.ZodLiteral<10>]
);

const baseAnswerRequest = z.object({
  question: z.string().trim().min(5, "Question is too short").max(2000, "Question is too long"),
  mode: z.enum(ANSWER_MODES),
  context: contextSchema,
  extraContext: z.string().max(4000).optional(),
});

/** Exam answers are marks-calibrated: marks is mandatory. */
export const examAnswerRequestSchema = baseAnswerRequest.extend({ mode: z.literal("exam"), marks: marksSchema });
/** Learn answers are not: marks is stripped so it never reaches the prompt. */
export const learnAnswerRequestSchema = baseAnswerRequest.extend({ mode: z.literal("learn") });

export const quizRequestSchema = z.object({
  difficulty: z.enum(QUIZ_DIFFICULTIES),
  questionCount: z.number().int().min(1).max(50),
  context: contextSchema,
  extraContext: z.string().max(4000).optional(),
});

/** Thrown for invalid inputs — never triggers fallback. */
export class AIInputError extends AIError {
  readonly issues: string[];
  constructor(issues: string[]) {
    super("configuration", `Invalid AI request: ${issues.join("; ")}`);
    this.name = "AIInputError";
    this.issues = issues;
  }
}

function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new AIInputError(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  return r.data;
}

export function generateExamAnswer(
  input: AnswerRequest,
  runtime: AiRuntime = getAiRuntime()
): Promise<AiResult<ExamAnswerResponse>> {
  const req = validate(examAnswerRequestSchema, { ...input, mode: "exam" });
  return runtime.execute({
    operation: "answer",
    messages: buildExamPrompt(req),
    schema: examAnswerResponseSchema,
    jsonSchema: EXAM_ANSWER_JSON_SCHEMA,
    maxOutputTokens: req.marks === 10 ? 4096 : 2048,
  });
}

export function generateLearnAnswer(
  input: AnswerRequest,
  runtime: AiRuntime = getAiRuntime()
): Promise<AiResult<LearnAnswerResponse>> {
  const { marks: _ignored, ...rest } = input;
  void _ignored;
  const req = validate(learnAnswerRequestSchema, { ...rest, mode: "learn" });
  return runtime.execute({
    operation: "answer",
    messages: buildLearnPrompt(req),
    schema: learnAnswerResponseSchema,
    jsonSchema: LEARN_ANSWER_JSON_SCHEMA,
    maxOutputTokens: 4096,
  });
}

/** Dispatches on `input.mode`. */
export function generateAnswer(input: AnswerRequest, runtime?: AiRuntime) {
  return input.mode === "learn" ? generateLearnAnswer(input, runtime) : generateExamAnswer(input, runtime);
}

export function generateQuiz(input: QuizRequest, runtime: AiRuntime = getAiRuntime()): Promise<AiResult<QuizResponse>> {
  const req = validate(quizRequestSchema, input);
  return runtime.execute({
    operation: "quiz",
    messages: buildQuizPrompt(req),
    schema: quizResponseSchemaFor(req.questionCount),
    jsonSchema: QUIZ_JSON_SCHEMA,
    maxOutputTokens: Math.min(8192, 400 * req.questionCount + 500),
  });
}

const sourceTextSchema = z.object({ label: z.string().trim().min(1).max(200), text: z.string().min(1) });

export const importantQuestionsRequestSchema = z.object({
  context: z.object({
    scheme: z.string().trim().min(1).max(50),
    branch: z.string().trim().min(1).max(100),
    semester: z.number().int().min(1).max(8),
    subject: z.string().trim().min(1).max(200),
    subjectCode: z.string().trim().max(50).nullable().optional(),
  }),
  modules: z.array(z.object({ number: z.number().int().min(1).max(20), title: z.string().trim().min(1).max(200), topics: z.string().max(4000).nullable().optional() })).min(1).max(20),
  syllabus: z.array(sourceTextSchema).min(1).max(10),
  papers: z.array(sourceTextSchema).min(1).max(20),
});

/**
 * Phase 11C: module-wise important questions from syllabus + PYQ text.
 * Admin-only operation (the feature core enforces that); uses the same
 * provider chain, timeout, retry and JSON validation as every other call.
 */
export function generateImportantQuestions(
  input: ImportantQuestionsRequest,
  runtime: AiRuntime = getAiRuntime()
): Promise<AiResult<ImportantQuestionsResponse>> {
  const req = validate(importantQuestionsRequestSchema, input);
  return runtime.execute({
    operation: "important_questions",
    messages: buildImportantQuestionsPrompt(req),
    schema: importantQuestionsResponseSchema,
    jsonSchema: IMPORTANT_QUESTIONS_JSON_SCHEMA,
    maxOutputTokens: 8192,
  });
}

/** Phase 20 — bounded, layered assistant turn (server-built context only). */
export { ASSISTANT_CONTEXT_MAX, ASSISTANT_HISTORY_MAX_MESSAGES, ASSISTANT_HISTORY_MESSAGE_MAX, ASSISTANT_INPUT_MESSAGE_MAX };

export const assistantRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is empty").max(ASSISTANT_INPUT_MESSAGE_MAX, "Message is too long"),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(ASSISTANT_HISTORY_MESSAGE_MAX) }))
    .max(ASSISTANT_HISTORY_MAX_MESSAGES)
    .default([]),
  context: z.string().max(ASSISTANT_CONTEXT_MAX).default(""),
});

export function generateAssistantReply(
  input: AssistantRequest,
  runtime: AiRuntime = getAiRuntime()
): Promise<AiResult<AssistantResponse>> {
  const req = validate(assistantRequestSchema, input);
  return runtime.execute({
    operation: "assistant",
    messages: buildAssistantPrompt(req),
    schema: assistantResponseSchema,
    jsonSchema: ASSISTANT_JSON_SCHEMA,
    maxOutputTokens: 2048,
  });
}

/**
 * Lightweight health check: confirms configuration and that at least one
 * provider can be constructed. Does NOT call any external API.
 */
export function aiHealthCheck(runtime: AiRuntime = getAiRuntime()) {
  const providers = runtime.providerNames();
  if (providers.length === 0) throw new AIConfigurationError("No usable AI provider configured");
  return { ok: true as const, provider: runtime.config.provider, chain: providers };
}
