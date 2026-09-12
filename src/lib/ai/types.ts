import type { AnswerMarks, AnswerMode, QuizDifficulty } from "@/types";

import type { ExamAnswerResponse, LearnAnswerResponse } from "./schemas/answer";
import type { AssistantResponse } from "./schemas/assistant";
import type { ImportantQuestionsResponse } from "./schemas/important-questions";
import type { QuizResponse } from "./schemas/quiz";

/**
 * Provider-independent AI contracts.
 *
 * Feature code (Phase 7+) depends only on these types plus `generate*()`
 * from `./index` — never on a provider SDK.
 */

/** Real providers that may appear in the fallback chain. */
export const REAL_AI_PROVIDERS = ["gemini", "groq", "openrouter"] as const;
export type RealAiProviderName = (typeof REAL_AI_PROVIDERS)[number];
export type AiProviderName = RealAiProviderName | "mock";

export type AiOperation = "answer" | "quiz" | "important_questions" | "assistant" | "health";

/** Academic context shared by every operation. */
export interface AcademicContext {
  scheme?: string;
  branch?: string;
  semester?: number;
  subject: string;
  module: string;
}

export interface AnswerRequest {
  question: string;
  /** Required for exam mode; ignored (and may be omitted) for learn mode. */
  marks?: AnswerMarks;
  mode: AnswerMode;
  context: AcademicContext;
  /** Extra hints (e.g. syllabus excerpt). Never user-identifying. */
  extraContext?: string;
}

export interface QuizRequest {
  difficulty: QuizDifficulty;
  questionCount: number;
  context: AcademicContext;
  extraContext?: string;
}

/** One source document already reduced to prompt-ready text (Phase 11C). */
export interface SourceDocumentText {
  /** e.g. "Semester 4 Syllabus" or "PYQ Dec 2023 (VTU)". Never a storage key. */
  label: string;
  text: string;
}

export interface ImportantQuestionsRequest {
  context: { scheme: string; branch: string; semester: number; subject: string; subjectCode?: string | null };
  modules: { number: number; title: string; topics?: string | null }[];
  syllabus: SourceDocumentText[];
  papers: SourceDocumentText[];
}

/** Phase 20 — one prior conversation turn (client-held, bounded, untrusted data). */
export interface AssistantHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantRequest {
  /** The student's new message (untrusted data). */
  message: string;
  history: AssistantHistoryMessage[];
  /** Server-built trusted context block (plain text). Never user-supplied. */
  context: string;
}

export type AnswerResponse = ExamAnswerResponse | LearnAnswerResponse;
export type { AssistantResponse, ExamAnswerResponse, ImportantQuestionsResponse, LearnAnswerResponse, QuizResponse };

/** Server-side diagnostics attached to every successful generation. */
export interface AiExecutionMeta {
  provider: AiProviderName;
  model: string;
  /** 1 = primary provider succeeded, 2 = first fallback, ... */
  fallbackAttempt: number;
  fallbackUsed: boolean;
  /** Providers that failed before this one, in order. */
  attemptedProviders: AiProviderName[];
  durationMs: number;
  /** Whether the malformed-output retry was needed. */
  retried: boolean;
}

export interface AiResult<T> {
  data: T;
  meta: AiExecutionMeta;
}

/** Chat-style prompt: one system message + one user message. */
export interface PromptMessages {
  system: string;
  user: string;
}

/**
 * What a provider adapter must implement. Adapters only deal with raw text
 * in / raw text out; prompt building, JSON extraction, Zod validation and
 * retries live in the shared runner so every provider behaves identically.
 */
export interface AIProvider {
  readonly name: AiProviderName;
  readonly model: string;
  /**
   * Run one completion. Must throw normalized `AIError`s (see ./errors).
   * When `json` is true the adapter should enable native JSON mode /
   * structured output if the provider supports it; the runner still
   * validates the result.
   */
  complete(input: {
    messages: PromptMessages;
    json: boolean;
    /** JSON Schema hint for providers with schema-constrained output. */
    jsonSchema?: Record<string, unknown>;
    signal: AbortSignal;
    maxOutputTokens?: number;
  }): Promise<{ text: string; model: string }>;
}
