import { GoogleGenAI } from "@google/genai";

import { errorFromException, errorFromStatus, AIResponseError } from "../errors";
import type { AIProvider } from "../types";

/**
 * Gemini adapter using the official `@google/genai` SDK (Gemini Developer
 * API). Uses native structured output (`responseMimeType` +
 * `responseJsonSchema`) when a schema hint is provided.
 */

export function createGeminiProvider(opts: { apiKey: string; model: string }): AIProvider {
  let client: GoogleGenAI | null = null;
  const getClient = () => (client ??= new GoogleGenAI({ apiKey: opts.apiKey }));

  return {
    name: "gemini",
    model: opts.model,
    async complete({ messages, json, jsonSchema, signal, maxOutputTokens }) {
      let text: string | undefined;
      try {
        const response = await getClient().models.generateContent({
          model: opts.model,
          contents: messages.user,
          config: {
            systemInstruction: messages.system,
            temperature: 0.4,
            maxOutputTokens,
            abortSignal: signal,
            ...(json
              ? { responseMimeType: "application/json", ...(jsonSchema ? { responseJsonSchema: jsonSchema } : {}) }
              : {}),
          },
        });
        text = response.text;
      } catch (err) {
        throw normalizeGeminiError(err);
      }
      if (!text) {
        throw new AIResponseError("gemini: empty completion", { provider: "gemini" });
      }
      return { text, model: opts.model };
    },
  };
}

function normalizeGeminiError(err: unknown) {
  // The SDK throws ApiError { status: number, message } for HTTP failures;
  // errorFromException already handles numeric `status`. Some SDK paths
  // surface the status only inside the message ("got status: 429 ...").
  const e = err as { status?: number; message?: string };
  if (typeof e?.status !== "number" && typeof e?.message === "string") {
    const m = /status:?\s*(\d{3})/i.exec(e.message);
    if (m) return errorFromStatus("gemini", Number(m[1]), e.message);
  }
  return errorFromException("gemini", err);
}
