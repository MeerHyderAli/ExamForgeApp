import type { AiConfig, RealProviderConfig } from "../config";
import {
  AIAuthenticationError,
  AIConfigurationError,
  AINetworkError,
  AIProviderError,
  AIRateLimitError,
  AIResponseError,
  AITimeoutError,
} from "../errors";
import { silentAiLogger } from "../logger";
import type { AIProvider, AiProviderName, RealAiProviderName } from "../types";

export const VALID_EXAM = JSON.stringify({
  title: "List comprehensions",
  content: "## Definition\n\nA list comprehension builds a list from an iterable in one expression.",
  keyPoints: ["Concise syntax", "Optional condition"],
  estimatedMarksCoverage: 0.9,
});

export const VALID_LEARN = JSON.stringify({
  title: "Understanding loops",
  content: "## Why loops?\n\nLoops repeat work. Think of a washing machine cycle repeating for each load.",
  keyPoints: ["Repeat", "Stop condition"],
  summary: "Loops repeat until a condition stops them.",
});

export function validQuiz(count: number) {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) => ({
      question: `Question number ${i + 1} about lists?`,
      options: ["Alpha", "Beta", "Gamma", "Delta"],
      correctAnswer: i % 4,
      explanation: "Because the definition says so.",
      topic: "lists",
    })),
  });
}

export type Behaviour =
  | { kind: "ok"; text?: string }
  | { kind: "rate_limit" }
  | { kind: "auth" }
  | { kind: "server" }
  | { kind: "timeout" }
  | { kind: "network" }
  | { kind: "malformed"; text?: string }
  | { kind: "hang" }
  | { kind: "throw_config" };

/** A scripted provider: each call consumes the next behaviour (last one repeats). */
export function scripted(name: AiProviderName, script: Behaviour[], okText = VALID_EXAM) {
  const calls: Behaviour[] = [];
  const provider: AIProvider & { calls: Behaviour[] } = {
    name,
    model: `${name}-test-model`,
    calls,
    async complete({ signal }) {
      const b = script[Math.min(calls.length, script.length - 1)];
      calls.push(b);
      switch (b.kind) {
        case "ok":
          return { text: b.text ?? okText, model: `${name}-test-model` };
        case "rate_limit":
          throw new AIRateLimitError(`${name}: 429`, { provider: name, status: 429 });
        case "auth":
          throw new AIAuthenticationError(`${name}: 401`, { provider: name, status: 401 });
        case "server":
          throw new AIProviderError(`${name}: 503`, { provider: name, status: 503 });
        case "timeout":
          throw new AITimeoutError(`${name}: timeout`, { provider: name });
        case "network":
          throw new AINetworkError(`${name}: fetch failed`, { provider: name });
        case "malformed":
          return { text: b.text ?? "Sure! Here you go: not json at all", model: `${name}-test-model` };
        case "hang":
          return new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))
          );
        case "throw_config":
          throw new AIConfigurationError(`${name}: bad`);
      }
    },
  };
  return provider;
}

export function config(chain: RealAiProviderName[], overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    provider: chain[0] ?? "mock",
    chain: chain.map((name) => ({ name, apiKey: "x", model: `${name}-model` })),
    openrouter: { freeOnly: true },
    mockModel: "mock-deterministic-v1",
    requestTimeoutMs: 5_000,
    maxAnswersPerDay: 50,
    maxQuizzesPerDay: 20,
    ...overrides,
  };
}

/** Build a `createProvider` hook from a map of scripted providers. */
export function providerMap(providers: Record<string, AIProvider>) {
  return (cfg: RealProviderConfig) => {
    const p = providers[cfg.name];
    if (!p) throw new Error(`no scripted provider for ${cfg.name}`);
    return p;
  };
}

export { silentAiLogger, AIResponseError };
