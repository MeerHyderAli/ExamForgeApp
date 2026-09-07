import type { ZodType } from "zod";

import { AIError, AIResponseError, AITimeoutError } from "./errors";
import { extractJson } from "./json";
import type { AiLogger } from "./logger";
import { repairInstructions } from "./prompts/shared";
import type { AIProvider, PromptMessages } from "./types";

/**
 * Runs ONE provider for ONE structured request:
 *   prompt → provider (with timeout) → extract JSON → Zod validate
 * with at most ONE controlled retry, and only for transient failures
 * (network / 5xx / malformed output). Auth, rate-limit, timeout and config
 * errors are thrown immediately so the chain can decide what to do.
 */

export interface RunOptions<T> {
  provider: AIProvider;
  messages: PromptMessages;
  schema: ZodType<T>;
  jsonSchema?: Record<string, unknown>;
  timeoutMs: number;
  maxOutputTokens?: number;
  logger: AiLogger;
}

export interface RunResult<T> {
  data: T;
  model: string;
  retried: boolean;
}

export async function runStructured<T>(opts: RunOptions<T>): Promise<RunResult<T>> {
  let messages = opts.messages;
  let lastError: AIError | undefined;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text, model } = await withTimeout(opts.provider, messages, opts);
      const parsed = extractJson(text);
      if (parsed === undefined) {
        throw new AIResponseError(`${opts.provider.name}: response was not JSON`, {
          provider: opts.provider.name,
          detail: `length=${text.length}`,
        });
      }
      const result = opts.schema.safeParse(parsed);
      if (!result.success) {
        throw new AIResponseError(`${opts.provider.name}: response failed schema validation`, {
          provider: opts.provider.name,
          detail: result.error.issues
            .slice(0, 3)
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
        });
      }
      return { data: result.data, model, retried: attempt > 0 };
    } catch (err) {
      const aiErr = err instanceof AIError ? err : new AIResponseError(String(err), { provider: opts.provider.name });
      lastError = aiErr;
      if (attempt === 0 && aiErr.retryable) {
        opts.logger.warn("generation.retry", {
          provider: opts.provider.name,
          model: opts.provider.model,
          kind: aiErr.kind,
          detail: aiErr.detail,
        });
        if (aiErr.kind === "response") {
          // Ask the model to repair its own output on the retry.
          messages = { system: messages.system, user: `${messages.user}\n\n${repairInstructions()}` };
        }
        continue;
      }
      throw aiErr;
    }
  }
  throw lastError ?? new AIResponseError(`${opts.provider.name}: unknown failure`);
}

async function withTimeout<T>(provider: AIProvider, messages: PromptMessages, opts: RunOptions<T>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    return await provider.complete({
      messages,
      json: true,
      jsonSchema: opts.jsonSchema,
      signal: controller.signal,
      maxOutputTokens: opts.maxOutputTokens,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new AITimeoutError(`${provider.name}: timed out after ${opts.timeoutMs}ms`, {
        provider: provider.name,
        cause: err,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
