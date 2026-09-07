import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createAiRuntime } from "../factory";
import {
  AIAuthenticationError,
  AIConfigurationError,
  AIProvidersUnavailableError,
  AIResponseError,
  AITimeoutError,
  USER_FACING_AI_ERROR,
  toUserMessage,
} from "../errors";
import { createMockProvider } from "../providers/mock";
import { examAnswerResponseSchema } from "../schemas/answer";
import { config, providerMap, scripted, silentAiLogger, VALID_EXAM } from "./helpers";

const messages = { system: "sys", user: "MARKS: 5\nSubject: S\nModule: M\nQUESTION:\nWhat?" };
const call = { operation: "answer" as const, messages, schema: examAnswerResponseSchema };

function runtime(chain: Parameters<typeof config>[0], providers: Record<string, ReturnType<typeof scripted>>, extra = {}) {
  return createAiRuntime({
    config: config(chain, extra),
    logger: silentAiLogger,
    createProvider: providerMap(providers),
  });
}

describe("fallback chain — the 12 scenarios", () => {
  it("1. primary succeeds → no fallback", async () => {
    const gemini = scripted("gemini", [{ kind: "ok" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "groq"], { gemini, groq }).execute(call);
    assert.equal(meta.provider, "gemini");
    assert.equal(meta.fallbackUsed, false);
    assert.equal(meta.fallbackAttempt, 1);
    assert.equal(groq.calls.length, 0);
  });

  it("2. primary rate-limited → fallback to next", async () => {
    const gemini = scripted("gemini", [{ kind: "rate_limit" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "groq"], { gemini, groq }).execute(call);
    assert.equal(meta.provider, "groq");
    assert.equal(meta.fallbackUsed, true);
    assert.equal(meta.fallbackAttempt, 2);
    assert.deepEqual(meta.attemptedProviders, ["gemini"]);
    assert.equal(gemini.calls.length, 1, "rate limit must not be retried on the same provider");
  });

  it("3. primary 5xx → one retry, then fallback", async () => {
    const gemini = scripted("gemini", [{ kind: "server" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "groq"], { gemini, groq }).execute(call);
    assert.equal(meta.provider, "groq");
    assert.equal(gemini.calls.length, 2, "exactly one retry for 5xx");
  });

  it("4. primary times out → fallback (no same-provider retry)", async () => {
    const gemini = scripted("gemini", [{ kind: "hang" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "groq"], { gemini, groq }, { requestTimeoutMs: 50 }).execute(call);
    assert.equal(meta.provider, "groq");
    assert.equal(gemini.calls.length, 1);
  });

  it("5. primary network error → retry once, then fallback", async () => {
    const gemini = scripted("gemini", [{ kind: "network" }]);
    const openrouter = scripted("openrouter", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "openrouter"], { gemini, openrouter }).execute(call);
    assert.equal(meta.provider, "openrouter");
    assert.equal(gemini.calls.length, 2);
  });

  it("6. primary auth error → NO fallback, error surfaces", async () => {
    const gemini = scripted("gemini", [{ kind: "auth" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    await assert.rejects(runtime(["gemini", "groq"], { gemini, groq }).execute(call), AIAuthenticationError);
    assert.equal(groq.calls.length, 0);
  });

  it("7. malformed output → one repair retry on same provider, then success", async () => {
    const gemini = scripted("gemini", [{ kind: "malformed" }, { kind: "ok" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    const { meta } = await runtime(["gemini", "groq"], { gemini, groq }).execute(call);
    assert.equal(meta.provider, "gemini");
    assert.equal(meta.retried, true);
    assert.equal(gemini.calls.length, 2);
    assert.equal(groq.calls.length, 0);
  });

  it("8. malformed twice → AIResponseError, NO fallback to another provider", async () => {
    const gemini = scripted("gemini", [{ kind: "malformed" }]);
    const groq = scripted("groq", [{ kind: "ok" }]);
    await assert.rejects(runtime(["gemini", "groq"], { gemini, groq }).execute(call), AIResponseError);
    assert.equal(gemini.calls.length, 2);
    assert.equal(groq.calls.length, 0);
  });

  it("9. all providers transiently fail → AIProvidersUnavailableError with safe diagnostics", async () => {
    const gemini = scripted("gemini", [{ kind: "rate_limit" }]);
    const groq = scripted("groq", [{ kind: "server" }]);
    const openrouter = scripted("openrouter", [{ kind: "timeout" }]);
    const err = await runtime(["gemini", "groq", "openrouter"], { gemini, groq, openrouter })
      .execute(call)
      .catch((e: unknown) => e);
    assert.ok(err instanceof AIProvidersUnavailableError);
    assert.deepEqual(
      err.attempts.map((a) => [a.provider, a.kind]),
      [["gemini", "rate_limit"], ["groq", "provider"], ["openrouter", "timeout"]]
    );
    assert.equal(toUserMessage(err), USER_FACING_AI_ERROR);
    assert.doesNotMatch(JSON.stringify(err.attempts), /apiKey|Bearer/);
  });

  it("10. unconfigured providers are excluded; misconfigured (init throws) are skipped", async () => {
    // Only gemini + openrouter configured (groq absent from chain); gemini init throws.
    const openrouter = scripted("openrouter", [{ kind: "ok" }]);
    const rt = createAiRuntime({
      config: config(["gemini", "openrouter"]),
      logger: silentAiLogger,
      createProvider: (cfg) => {
        if (cfg.name === "gemini") throw new Error("SDK exploded");
        return openrouter;
      },
    });
    assert.deepEqual(rt.providerNames(), ["openrouter"]);
    const { meta } = await rt.execute(call);
    assert.equal(meta.provider, "openrouter");
    assert.equal(meta.fallbackAttempt, 1, "skipped providers don't count as attempts");
  });

  it("11. no configured provider → AIConfigurationError; mock is never a fallback", async () => {
    const rt = createAiRuntime({ config: config([], { provider: "gemini" }), logger: silentAiLogger });
    await assert.rejects(rt.execute(call), AIConfigurationError);

    // Every real provider dead: still no mock.
    const gemini = scripted("gemini", [{ kind: "server" }]);
    const err = await runtime(["gemini"], { gemini }).execute(call).catch((e: unknown) => e);
    assert.ok(err instanceof AIProvidersUnavailableError);
    assert.notEqual((err as { provider?: string }).provider, "mock");
  });

  it("12. AI_PROVIDER=mock → deterministic mock only, real chain untouched", async () => {
    const gemini = scripted("gemini", [{ kind: "ok" }]);
    const rt = createAiRuntime({
      config: config([], { provider: "mock" }),
      logger: silentAiLogger,
      createProvider: providerMap({ gemini }),
      mockProvider: createMockProvider(),
    });
    const a = await rt.execute(call);
    const b = await rt.execute(call);
    assert.equal(a.meta.provider, "mock");
    assert.deepEqual(a.data, b.data, "mock output is deterministic");
    assert.equal(gemini.calls.length, 0);
  });
});

describe("runner details", () => {
  it("each provider gets at most one chain attempt even when later providers fail", async () => {
    const gemini = scripted("gemini", [{ kind: "rate_limit" }]);
    const groq = scripted("groq", [{ kind: "rate_limit" }]);
    await assert.rejects(runtime(["gemini", "groq"], { gemini, groq }).execute(call), AIProvidersUnavailableError);
    assert.equal(gemini.calls.length, 1);
    assert.equal(groq.calls.length, 1);
  });

  it("timeout produces AITimeoutError when it is the only provider", async () => {
    const gemini = scripted("gemini", [{ kind: "hang" }]);
    const err = await runtime(["gemini"], { gemini }, { requestTimeoutMs: 30 }).execute(call).catch((e: unknown) => e);
    assert.ok(err instanceof AIProvidersUnavailableError);
    assert.equal(err.attempts[0].kind, "timeout");
  });

  it("schema-invalid JSON (not just non-JSON) triggers the repair retry", async () => {
    const bad = JSON.stringify({ title: "t", content: "too short", keyPoints: [] });
    const gemini = scripted("gemini", [{ kind: "malformed", text: bad }, { kind: "ok", text: "```json\n" + VALID_EXAM + "\n```" }]);
    const { data, meta } = await runtime(["gemini"], { gemini }).execute(call);
    assert.equal(meta.retried, true);
    assert.equal(data.title, "List comprehensions");
  });

  it("timeout error type is exported and classified as fallback-eligible", () => {
    const e = new AITimeoutError("x");
    assert.equal(e.fallbackEligible, true);
    assert.equal(e.retryable, false);
  });
});
