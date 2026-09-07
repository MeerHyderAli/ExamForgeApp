import { z } from "zod";

import { AIConfigurationError } from "./errors";
import { REAL_AI_PROVIDERS, type AiProviderName, type RealAiProviderName } from "./types";

/**
 * Centralized AI configuration — the SINGLE place AI environment variables
 * are read. Everything else (factory, adapters, API routes) calls
 * `getAiConfig()`; nothing reads `process.env.*_API_KEY` directly.
 *
 * Provider selection:
 *   AI_PROVIDER=gemini|groq|openrouter  → primary provider; the fallback
 *     chain is built from ALL configured real providers in the fixed
 *     priority order gemini → groq → openrouter, starting from the primary.
 *   AI_PROVIDER=mock                    → deterministic offline provider
 *     (development/tests only). Mock is NEVER part of a real chain.
 *
 * Only the primary provider's key is required; other keys are optional and
 * simply enable extra fallbacks.
 */

export { AI_PROVIDERS_LIST as AI_PROVIDERS };
const AI_PROVIDERS_LIST = [...REAL_AI_PROVIDERS, "mock"] as const satisfies readonly AiProviderName[];
export type { AiProviderName };

/** Default models. Override per provider with *_MODEL env vars. */
export const DEFAULT_MODELS: Record<RealAiProviderName, string> = {
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  openrouter: "openrouter/free",
};

export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

export interface RealProviderConfig {
  name: RealAiProviderName;
  apiKey: string;
  model: string;
}

export interface OpenRouterOptions {
  /** Refuse paid endpoints (provider.max_price = 0). Default true. */
  freeOnly: boolean;
}

export interface AiConfig {
  /** The provider selected by AI_PROVIDER. */
  provider: AiProviderName;
  /**
   * Ordered chain of configured real providers to try, starting with the
   * primary. Empty when provider === "mock".
   */
  chain: RealProviderConfig[];
  openrouter: OpenRouterOptions;
  /** Model used by the mock provider (for metadata only). */
  mockModel: string;
  requestTimeoutMs: number;
  /** Per-user daily limits (enforced from Phase 7/8 via `ai_usage`). */
  maxAnswersPerDay: number;
  maxQuizzesPerDay: number;
}

const nonEmpty = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const aiEnvSchema = z.object({
  AI_PROVIDER: z.enum(AI_PROVIDERS_LIST).default("mock"),
  GEMINI_API_KEY: nonEmpty,
  GROQ_API_KEY: nonEmpty,
  OPENROUTER_API_KEY: nonEmpty,
  GEMINI_MODEL: nonEmpty,
  GROQ_MODEL: nonEmpty,
  OPENROUTER_MODEL: nonEmpty,
  OPENROUTER_FREE_ONLY: z
    .enum(["true", "false", "1", "0"])
    .default("true")
    .transform((v) => v === "true" || v === "1"),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(DEFAULT_REQUEST_TIMEOUT_MS),
  AI_MAX_ANSWERS_PER_DAY: z.coerce.number().int().positive().default(50),
  AI_MAX_QUIZZES_PER_DAY: z.coerce.number().int().positive().default(20),
});

export type AiEnv = z.infer<typeof aiEnvSchema>;

const KEY_FIELD = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
} as const satisfies Record<RealAiProviderName, keyof AiEnv>;

const MODEL_FIELD = {
  gemini: "GEMINI_MODEL",
  groq: "GROQ_MODEL",
  openrouter: "OPENROUTER_MODEL",
} as const satisfies Record<RealAiProviderName, keyof AiEnv>;

/** Injectable env source so tests can exercise config without mutating process.env. */
export type EnvSource = Partial<Record<keyof AiEnv, string | undefined>>;

function readEnv(): EnvSource {
  return {
    AI_PROVIDER: process.env.AI_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GROQ_MODEL: process.env.GROQ_MODEL,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    OPENROUTER_FREE_ONLY: process.env.OPENROUTER_FREE_ONLY,
    AI_REQUEST_TIMEOUT_MS: process.env.AI_REQUEST_TIMEOUT_MS,
    AI_MAX_ANSWERS_PER_DAY: process.env.AI_MAX_ANSWERS_PER_DAY,
    AI_MAX_QUIZZES_PER_DAY: process.env.AI_MAX_QUIZZES_PER_DAY,
  };
}

/**
 * Returns the validated AI configuration.
 *
 * Throws `AIConfigurationError` with a developer-friendly message when the
 * environment is invalid — most commonly when AI_PROVIDER names a provider
 * whose key is missing. Callers must never forward the message to users.
 */
export function getAiConfig(env: EnvSource = readEnv()): AiConfig {
  const parsed = aiEnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join(", ");
    throw new AIConfigurationError(`Invalid AI configuration — ${details}`);
  }
  const e = parsed.data;

  const configured: RealProviderConfig[] = REAL_AI_PROVIDERS.flatMap((name) => {
    const apiKey = e[KEY_FIELD[name]];
    return apiKey ? [{ name, apiKey, model: e[MODEL_FIELD[name]] ?? DEFAULT_MODELS[name] }] : [];
  });

  let chain: RealProviderConfig[] = [];
  if (e.AI_PROVIDER !== "mock") {
    const primary = configured.find((p) => p.name === e.AI_PROVIDER);
    if (!primary) {
      throw new AIConfigurationError(
        `AI provider "${e.AI_PROVIDER}" is selected but ${KEY_FIELD[e.AI_PROVIDER]} is not set. ` +
          "Add the key to your environment or switch AI_PROVIDER to a configured " +
          'provider (or "mock" for local development).'
      );
    }
    // Primary first, then the remaining configured providers in priority order.
    chain = [primary, ...configured.filter((p) => p.name !== primary.name)];
  }

  return {
    provider: e.AI_PROVIDER,
    chain,
    openrouter: { freeOnly: e.OPENROUTER_FREE_ONLY },
    mockModel: "mock-deterministic-v1",
    requestTimeoutMs: e.AI_REQUEST_TIMEOUT_MS,
    maxAnswersPerDay: e.AI_MAX_ANSWERS_PER_DAY,
    maxQuizzesPerDay: e.AI_MAX_QUIZZES_PER_DAY,
  };
}

/**
 * Safe-to-log summary (no keys): which providers are configured and the
 * effective chain. Used by the test route and startup diagnostics.
 */
export function describeAiConfig(config: AiConfig = getAiConfig()) {
  return {
    provider: config.provider,
    chain: config.chain.map((p) => ({ provider: p.name, model: p.model })),
    openrouterFreeOnly: config.openrouter.freeOnly,
    requestTimeoutMs: config.requestTimeoutMs,
    limits: { answersPerDay: config.maxAnswersPerDay, quizzesPerDay: config.maxQuizzesPerDay },
  };
}
