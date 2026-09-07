import { errorFromException, errorFromStatus, AIResponseError } from "../errors";
import type { AIProvider, AiProviderName } from "../types";

/**
 * Minimal OpenAI-compatible chat-completions client (plain `fetch`, no SDK).
 * Used by Groq and OpenRouter, which both expose this API shape.
 */

export interface OpenAICompatibleOptions {
  name: AiProviderName;
  baseUrl: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
  /** Whether the endpoint honours `response_format: {type: "json_object"}`. */
  supportsJsonMode: boolean;
  /** Extra top-level request fields (e.g. OpenRouter `provider` routing). */
  extraBody?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}

interface ChatCompletion {
  model?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
}

export function createOpenAICompatibleProvider(opts: OpenAICompatibleOptions): AIProvider {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: opts.name,
    model: opts.model,
    async complete({ messages, json, signal, maxOutputTokens }) {
      const body: Record<string, unknown> = {
        model: opts.model,
        messages: [
          { role: "system", content: messages.system },
          { role: "user", content: messages.user },
        ],
        temperature: 0.4,
        ...opts.extraBody,
      };
      if (maxOutputTokens) body.max_tokens = maxOutputTokens;
      if (json && opts.supportsJsonMode) body.response_format = { type: "json_object" };

      let res: Response;
      try {
        res = await doFetch(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${opts.apiKey}`,
            ...opts.extraHeaders,
          },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        throw errorFromException(opts.name, err);
      }

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw errorFromStatus(opts.name, res.status, summarizeErrorBody(text));
      }

      const data = (await res.json().catch(() => null)) as ChatCompletion | null;
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== "string" || text.length === 0) {
        throw new AIResponseError(`${opts.name}: empty completion`, { provider: opts.name });
      }
      return { text, model: data?.model ?? opts.model };
    },
  };
}

/** Pull a short message out of an error body without logging the whole thing. */
function summarizeErrorBody(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    /* not JSON */
  }
  return text.slice(0, 200);
}
