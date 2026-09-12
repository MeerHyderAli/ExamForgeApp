import type { ZodType } from "zod";

import { getAiConfig, type AiConfig, type RealProviderConfig } from "./config";
import { AIConfigurationError, AIError, AIProvidersUnavailableError } from "./errors";
import { defaultAiLogger, logSuccess, type AiLogger } from "./logger";
import { createGeminiProvider } from "./providers/gemini";
import { createGroqProvider } from "./providers/groq";
import { createMockProvider } from "./providers/mock";
import { createOpenRouterProvider } from "./providers/openrouter";
import { runStructured } from "./runner";
import type { AIProvider, AiExecutionMeta, AiOperation, AiProviderName, AiResult, PromptMessages } from "./types";

/**
 * Provider factory + ordered fallback chain.
 *
 * - Providers are instantiated lazily (first use) and cached per process.
 * - The chain contains only providers with a configured key, in the order
 *   computed by `getAiConfig()` (primary first, then gemini → groq → openrouter).
 * - A provider that throws during construction is logged and skipped.
 * - Fallback happens ONLY on transient errors (rate limit / 5xx / timeout /
 *   network). Authentication, configuration, input and response errors stop
 *   the chain immediately (after the runner's own single retry for response
 *   errors).
 * - Mock is used only when AI_PROVIDER=mock and is never a fallback.
 * - Each provider gets at most one *chain* attempt per request.
 */

export interface AiRuntimeOptions {
  config?: AiConfig;
  logger?: AiLogger;
  /** Test hook: override provider construction. */
  createProvider?: (cfg: RealProviderConfig, config: AiConfig) => AIProvider;
  /** Test hook: override the mock provider. */
  mockProvider?: AIProvider;
}

export interface StructuredCall<T> {
  operation: AiOperation;
  messages: PromptMessages;
  schema: ZodType<T>;
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
}

export interface AiRuntime {
  readonly config: AiConfig;
  /** Names of providers that will be tried, in order. */
  providerNames(): AiProviderName[];
  execute<T>(call: StructuredCall<T>): Promise<AiResult<T>>;
}

function defaultCreateProvider(cfg: RealProviderConfig, config: AiConfig): AIProvider {
  switch (cfg.name) {
    case "gemini":
      return createGeminiProvider(cfg);
    case "groq":
      return createGroqProvider(cfg);
    case "openrouter":
      return createOpenRouterProvider({ ...cfg, freeOnly: config.openrouter.freeOnly });
  }
}

export function createAiRuntime(opts: AiRuntimeOptions = {}): AiRuntime {
  const config = opts.config ?? getAiConfig();
  const logger = opts.logger ?? defaultAiLogger;
  const build = opts.createProvider ?? defaultCreateProvider;
  const cache = new Map<AiProviderName, AIProvider | null>(); // null = failed to construct

  function resolve(cfg: RealProviderConfig): AIProvider | null {
    if (cache.has(cfg.name)) return cache.get(cfg.name)!;
    let provider: AIProvider | null = null;
    try {
      provider = build(cfg, config);
    } catch (err) {
      logger.error("provider.init_failed", { provider: cfg.name, model: cfg.model, error: describe(err) });
    }
    cache.set(cfg.name, provider);
    return provider;
  }

  function candidates(): AIProvider[] {
    if (config.provider === "mock") return [opts.mockProvider ?? createMockProvider()];
    return config.chain.map(resolve).filter((p): p is AIProvider => p !== null);
  }

  return {
    config,
    providerNames: () => candidates().map((p) => p.name),
    async execute<T>(call: StructuredCall<T>): Promise<AiResult<T>> {
      const providers = candidates();
      if (providers.length === 0) {
        throw new AIConfigurationError(
          "No usable AI provider is configured. Set AI_PROVIDER and the matching *_API_KEY."
        );
      }

      const started = Date.now();
      const attempted: AiProviderName[] = [];
      const failures: AIProvidersUnavailableError["attempts"][number][] = [];

      for (let i = 0; i < providers.length; i++) {
        const provider = providers[i];
        try {
          const result = await runStructured({
            provider,
            messages: call.messages,
            schema: call.schema,
            jsonSchema: call.jsonSchema,
            timeoutMs: config.requestTimeoutMs,
            maxOutputTokens: call.maxOutputTokens,
            logger,
          });
          const meta: AiExecutionMeta = {
            provider: provider.name,
            model: result.model,
            fallbackAttempt: i + 1,
            fallbackUsed: i > 0,
            attemptedProviders: attempted,
            durationMs: Date.now() - started,
            retried: result.retried,
          };
          logSuccess(logger, call.operation, meta);
          return { data: result.data, meta };
        } catch (err) {
          const aiErr = err instanceof AIError ? err : new AIError("provider", describe(err), { provider: provider.name });
          attempted.push(provider.name);
          failures.push({ provider: provider.name, kind: aiErr.kind, detail: aiErr.detail });
          const hasNext = i < providers.length - 1;
          logger.warn("provider.failed", {
            operation: call.operation,
            provider: provider.name,
            model: provider.model,
            kind: aiErr.kind,
            status: aiErr.status,
            detail: aiErr.detail,
            willFallback: hasNext && aiErr.fallbackEligible,
          });
          if (!aiErr.fallbackEligible) {
            // Auth / config / response errors: do not mask by trying elsewhere.
            throw aiErr;
          }
        }
      }

      const unavailable = new AIProvidersUnavailableError(failures);
      logger.error("providers.unavailable", { operation: call.operation, attempts: failures, durationMs: Date.now() - started });
      throw unavailable;
    },
  };
}

let shared: AiRuntime | undefined;

/** Process-wide lazily created runtime (reads env once). */
export function getAiRuntime(): AiRuntime {
  return (shared ??= createAiRuntime());
}

/** Test/dev hook: forget the cached runtime (e.g. after env changes). */
export function resetAiRuntime() {
  shared = undefined;
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : String(err).slice(0, 200);
}
