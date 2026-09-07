import { createOpenAICompatibleProvider } from "./openai-compatible";
import type { AIProvider } from "../types";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/**
 * OpenRouter's Free Models Router: picks an available free model per
 * request, filtering for the capabilities the request needs.
 */
export const OPENROUTER_FREE_ROUTER = "openrouter/free";

export function createOpenRouterProvider(opts: {
  apiKey: string;
  model: string;
  /**
   * When true (default), every request carries `provider.max_price = 0`,
   * so OpenRouter refuses paid endpoints instead of charging credits —
   * even if OPENROUTER_MODEL points at a paid model.
   */
  freeOnly?: boolean;
  fetchImpl?: typeof fetch;
}): AIProvider {
  const freeOnly = opts.freeOnly ?? true;
  return createOpenAICompatibleProvider({
    name: "openrouter",
    baseUrl: OPENROUTER_BASE_URL,
    apiKey: opts.apiKey,
    model: opts.model,
    // JSON mode support varies per upstream model on OpenRouter; rely on
    // prompt instructions + extraction instead of a hard response_format.
    supportsJsonMode: false,
    extraHeaders: {
      "HTTP-Referer": "https://examforge.app",
      "X-Title": "ExamForge",
    },
    extraBody: freeOnly ? { provider: { max_price: { prompt: 0, completion: 0 } } } : undefined,
    fetchImpl: opts.fetchImpl,
  });
}
