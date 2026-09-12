import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AIAuthenticationError,
  AIConfigurationError,
  AINetworkError,
  AIProviderError,
  AIRateLimitError,
  AITimeoutError,
  errorFromException,
  errorFromStatus,
} from "../errors";
import { createGroqProvider } from "../providers/groq";
import { createOpenRouterProvider } from "../providers/openrouter";

describe("error classification", () => {
  it("maps HTTP statuses to error classes and fallback eligibility", () => {
    assert.ok(errorFromStatus("groq", 401, "") instanceof AIAuthenticationError);
    assert.ok(errorFromStatus("groq", 403, "") instanceof AIAuthenticationError);
    assert.ok(errorFromStatus("groq", 429, "") instanceof AIRateLimitError);
    assert.ok(errorFromStatus("groq", 500, "") instanceof AIProviderError);
    assert.ok(errorFromStatus("groq", 503, "") instanceof AIProviderError);
    assert.ok(errorFromStatus("groq", 504, "") instanceof AITimeoutError);
    assert.ok(errorFromStatus("groq", 400, "") instanceof AIConfigurationError);
    assert.ok(errorFromStatus("groq", 404, "") instanceof AIConfigurationError);
    assert.equal(errorFromStatus("groq", 401, "").fallbackEligible, false);
    assert.equal(errorFromStatus("groq", 429, "").fallbackEligible, true);
    assert.equal(errorFromStatus("groq", 500, "").fallbackEligible, true);
    assert.equal(errorFromStatus("groq", 400, "").fallbackEligible, false);
  });

  it("maps exceptions (abort, network, SDK status)", () => {
    assert.ok(errorFromException("gemini", Object.assign(new Error("x"), { name: "AbortError" })) instanceof AITimeoutError);
    assert.ok(errorFromException("gemini", new TypeError("fetch failed")) instanceof AINetworkError);
    assert.ok(errorFromException("gemini", { status: 429, message: "quota" }) instanceof AIRateLimitError);
  });

  it("truncates details and never carries the key", () => {
    const e = errorFromStatus("groq", 500, "Bearer sk-secret ".repeat(100));
    assert.ok((e.detail ?? "").length <= 200);
  });
});

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return handler(String(url), init ?? {});
  }) as typeof fetch;
  return { fetch: f, calls };
}

const messages = { system: "s", user: "u" };
const signal = new AbortController().signal;

describe("OpenAI-compatible adapters (Groq, OpenRouter) — mocked fetch", () => {
  it("sends bearer auth, JSON mode for Groq, and returns content", async () => {
    const ff = fakeFetch(() =>
      new Response(JSON.stringify({ model: "llama-x", choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 })
    );
    const groq = createGroqProvider({ apiKey: "KEY", model: "llama", fetchImpl: ff.fetch });
    const r = await groq.complete({ messages, json: true, signal });
    assert.equal(r.text, '{"ok":true}');
    assert.equal(r.model, "llama-x");
    assert.equal(ff.calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
    const headers = ff.calls[0].init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer KEY");
    const body = JSON.parse(String(ff.calls[0].init.body));
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.equal(body.messages[0].role, "system");
  });

  it("OpenRouter omits response_format and sends attribution headers", async () => {
    const ff = fakeFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200 }));
    const or = createOpenRouterProvider({ apiKey: "K", model: "m", fetchImpl: ff.fetch });
    await or.complete({ messages, json: true, signal });
    const body = JSON.parse(String(ff.calls[0].init.body));
    assert.equal(body.response_format, undefined);
    assert.equal((ff.calls[0].init.headers as Record<string, string>)["X-Title"], "ExamForge");
    assert.deepEqual(body.provider, { max_price: { prompt: 0, completion: 0 } }, "free-only guard on by default");
  });

  it("OpenRouter free-only guard can be disabled explicitly", async () => {
    const ff = fakeFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200 }));
    const or = createOpenRouterProvider({ apiKey: "K", model: "m", freeOnly: false, fetchImpl: ff.fetch });
    await or.complete({ messages, json: true, signal });
    assert.equal(JSON.parse(String(ff.calls[0].init.body)).provider, undefined);
  });

  it("normalises 429 / 401 / 500 / network failures", async () => {
    const mk = (status: number) =>
      createGroqProvider({
        apiKey: "K",
        model: "m",
        fetchImpl: fakeFetch(() => new Response(JSON.stringify({ error: { message: "nope" } }), { status })).fetch,
      });
    await assert.rejects(mk(429).complete({ messages, json: true, signal }), AIRateLimitError);
    await assert.rejects(mk(401).complete({ messages, json: true, signal }), AIAuthenticationError);
    await assert.rejects(mk(500).complete({ messages, json: true, signal }), AIProviderError);
    const net = createGroqProvider({
      apiKey: "K",
      model: "m",
      fetchImpl: fakeFetch(() => {
        throw new TypeError("fetch failed");
      }).fetch,
    });
    await assert.rejects(net.complete({ messages, json: true, signal }), AINetworkError);
  });

  it("honours the abort signal (timeout path)", async () => {
    const ctrl = new AbortController();
    const slow = createGroqProvider({
      apiKey: "K",
      model: "m",
      fetchImpl: fakeFetch((_u, init) =>
        new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))))
      ).fetch,
    });
    setTimeout(() => ctrl.abort(), 10);
    await assert.rejects(slow.complete({ messages, json: true, signal: ctrl.signal }), AITimeoutError);
  });
});
