import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_MODELS, describeAiConfig, getAiConfig } from "../config";
import { AIConfigurationError } from "../errors";

describe("getAiConfig", () => {
  it("defaults to mock with no env and needs no keys", () => {
    const c = getAiConfig({});
    assert.equal(c.provider, "mock");
    assert.deepEqual(c.chain, []);
    assert.equal(c.requestTimeoutMs, 30_000);
    assert.equal(c.maxAnswersPerDay, 50);
    assert.equal(c.maxQuizzesPerDay, 20);
  });

  it("requires only the active provider's key", () => {
    assert.throws(() => getAiConfig({ AI_PROVIDER: "gemini" }), (e: unknown) => {
      assert.ok(e instanceof AIConfigurationError);
      assert.match(e.message, /GEMINI_API_KEY/);
      return true;
    });
    const c = getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" });
    assert.deepEqual(c.chain.map((p) => p.name), ["gemini"]);
  });

  it("treats empty-string keys as unset", () => {
    assert.throws(() => getAiConfig({ AI_PROVIDER: "groq", GROQ_API_KEY: "   " }), AIConfigurationError);
  });

  it("builds the chain primary-first, then priority order gemini → groq → openrouter", () => {
    const all = { GEMINI_API_KEY: "a", GROQ_API_KEY: "b", OPENROUTER_API_KEY: "c" };
    assert.deepEqual(getAiConfig({ AI_PROVIDER: "gemini", ...all }).chain.map((p) => p.name), ["gemini", "groq", "openrouter"]);
    assert.deepEqual(getAiConfig({ AI_PROVIDER: "groq", ...all }).chain.map((p) => p.name), ["groq", "gemini", "openrouter"]);
    assert.deepEqual(
      getAiConfig({ AI_PROVIDER: "openrouter", GEMINI_API_KEY: "a", OPENROUTER_API_KEY: "c" }).chain.map((p) => p.name),
      ["openrouter", "gemini"]
    );
  });

  it("applies the current Gemini default model and env overrides", () => {
    assert.equal(DEFAULT_MODELS.gemini, "gemini-3.6-flash");

    const c = getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "a", GROQ_API_KEY: "b", GROQ_MODEL: "custom-groq" });
    assert.equal(c.chain[0].model, DEFAULT_MODELS.gemini);
    assert.equal(c.chain[1].model, "custom-groq");
  });

  it("OpenRouter defaults to the free router with the free-only guard", () => {
    const c = getAiConfig({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k" });
    assert.equal(c.chain[0].model, "openrouter/free");
    assert.equal(c.openrouter.freeOnly, true);
    assert.equal(getAiConfig({ OPENROUTER_FREE_ONLY: "false" }).openrouter.freeOnly, false);
    assert.throws(() => getAiConfig({ OPENROUTER_FREE_ONLY: "yes" }), /OPENROUTER_FREE_ONLY/);
  });

  it("validates numeric settings with clear errors", () => {
    assert.throws(() => getAiConfig({ AI_REQUEST_TIMEOUT_MS: "10" }), /AI_REQUEST_TIMEOUT_MS/);
    assert.throws(() => getAiConfig({ AI_MAX_ANSWERS_PER_DAY: "-1" }), /AI_MAX_ANSWERS_PER_DAY/);
    assert.throws(() => getAiConfig({ AI_PROVIDER: "openai" }), /AI_PROVIDER/);
    assert.equal(getAiConfig({ AI_REQUEST_TIMEOUT_MS: "5000" }).requestTimeoutMs, 5000);
  });

  it("describeAiConfig never exposes keys", () => {
    const d = describeAiConfig(getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "super-secret" }));
    assert.doesNotMatch(JSON.stringify(d), /super-secret|apiKey/);
    assert.deepEqual(d.chain, [{ provider: "gemini", model: DEFAULT_MODELS.gemini }]);
  });
});
