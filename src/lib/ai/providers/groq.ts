import { createOpenAICompatibleProvider } from "./openai-compatible";
import type { AIProvider } from "../types";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function createGroqProvider(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch }): AIProvider {
  return createOpenAICompatibleProvider({
    name: "groq",
    baseUrl: GROQ_BASE_URL,
    apiKey: opts.apiKey,
    model: opts.model,
    supportsJsonMode: true,
    fetchImpl: opts.fetchImpl,
  });
}
