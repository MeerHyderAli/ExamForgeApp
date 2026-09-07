import { createOpenAICompatibleProvider } from "./openai-compatible";
import type { AIProvider } from "../types";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export function createOpenRouterProvider(opts: {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}): AIProvider {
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
    fetchImpl: opts.fetchImpl,
  });
}
