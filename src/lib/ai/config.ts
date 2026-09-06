import { z } from "zod";

/**
 * Centralized AI provider configuration.
 *
 * This is the SINGLE place where AI-related environment variables are read
 * and provider selection is resolved. The rest of the application (API
 * routes, business logic, UI) must go through `getAiConfig()` — never read
 * AI environment variables directly elsewhere.
 *
 * Switching providers is a configuration change:
 *   AI_PROVIDER=groq  +  GROQ_API_KEY=...
 * ...and nothing in the app code needs to change (see Phase 6 for the
 * provider factory and adapters in `src/lib/ai/providers/`).
 */

export const AI_PROVIDERS = ["gemini", "groq", "openrouter", "mock"] as const;

export type AiProviderName = (typeof AI_PROVIDERS)[number];

export interface AiConfig {
  /** The currently selected provider. */
  provider: AiProviderName;
  /** API key for the selected provider (empty string for "mock"). */
  apiKey: string;
  /** Maximum AI answer generations per user per day. */
  maxAnswersPerDay: number;
  /** Maximum AI quiz generations per user per day. */
  maxQuizzesPerDay: number;
}

const aiEnvSchema = z.object({
  AI_PROVIDER: z.enum(AI_PROVIDERS).default("mock"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  AI_MAX_ANSWERS_PER_DAY: z.coerce.number().int().positive().default(50),
  AI_MAX_QUIZZES_PER_DAY: z.coerce.number().int().positive().default(20),
});

export type AiEnv = z.infer<typeof aiEnvSchema>;

const providerApiKeyField: Record<
  AiProviderName,
  "GEMINI_API_KEY" | "GROQ_API_KEY" | "OPENROUTER_API_KEY" | null
> = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  mock: null,
};

/**
 * Returns the validated AI configuration for the selected provider.
 *
 * Throws a descriptive error when the configuration is invalid (e.g. the
 * selected provider has no API key configured). Callers in API routes
 * should catch this and return a user-friendly error.
 */
export function getAiConfig(): AiConfig {
  const parsed = aiEnvSchema.safeParse({
    AI_PROVIDER: process.env.AI_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    AI_MAX_ANSWERS_PER_DAY: process.env.AI_MAX_ANSWERS_PER_DAY,
    AI_MAX_QUIZZES_PER_DAY: process.env.AI_MAX_QUIZZES_PER_DAY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join(", ");
    throw new Error(`Invalid AI configuration — ${details}`);
  }

  const env = parsed.data;
  const keyField = providerApiKeyField[env.AI_PROVIDER];
  const apiKey = keyField ? env[keyField] : undefined;

  if (keyField && !apiKey) {
    throw new Error(
      `AI provider "${env.AI_PROVIDER}" is selected but ${keyField} is not ` +
        "set. Add the key to your environment or switch AI_PROVIDER to a " +
        'configured provider (or "mock" for local development).'
    );
  }

  return {
    provider: env.AI_PROVIDER,
    apiKey: apiKey ?? "",
    maxAnswersPerDay: env.AI_MAX_ANSWERS_PER_DAY,
    maxQuizzesPerDay: env.AI_MAX_QUIZZES_PER_DAY,
  };
}
