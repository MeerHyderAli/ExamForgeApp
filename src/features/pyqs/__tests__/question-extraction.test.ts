import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizeQuestionTextForHash, parsePyqQuestionsFromText, PYQ_QUESTION_EXTRACTOR_VERSION } from "@/features/pyqs/question-extraction";

test("deterministic parser extracts sections, numbering, marks and page provenance", () => {
  const parsed = parsePyqQuestionsFromText(`SECTION A\n1. Explain OSI reference model. (10 Marks)\nInclude all seven layers.\nQ2. Define routing and forwarding. [5]\n\fPART B\n3) Compare TCP and UDP with examples. 10M\n4 (a) Explain congestion control briefly.`);
  assert.equal(parsed.status, "COMPLETED");
  assert.equal(parsed.errorCode, null);
  assert.equal(parsed.questions.length, 4);
  assert.deepEqual(parsed.questions.map((q) => q.questionLabel), ["1", "Q2", "3", "4(a)"]);
  assert.equal(parsed.questions[0]?.section, "SECTION A");
  assert.equal(parsed.questions[0]?.marks, 10);
  assert.equal(parsed.questions[0]?.pageStart, 1);
  assert.equal(parsed.questions[2]?.section, "PART B");
  assert.equal(parsed.questions[2]?.pageStart, 2);
  assert.equal(parsed.questions[2]?.marks, 10);
  assert.match(parsed.questions[3]?.questionText ?? "", /congestion control/i);
});

test("ambiguous duplicate labels produce NEEDS_REVIEW instead of fabricated certainty", () => {
  const parsed = parsePyqQuestionsFromText(`SECTION A\n1. Explain process scheduling in detail.\n1. Explain process scheduling again with a diagram.`);
  assert.equal(parsed.status, "NEEDS_REVIEW");
  assert.equal(parsed.errorCode, "ambiguous_duplicate_labels");
  assert.equal(parsed.questions.length, 2);
  assert.equal(parsed.questions.every((q) => q.extractionState === "NEEDS_REVIEW"), true);
});

test("text without reliable boundaries becomes NEEDS_REVIEW with no invented question rows", () => {
  const parsed = parsePyqQuestionsFromText("This scanned page has loose prose but no stable question numbering.");
  assert.equal(parsed.status, "NEEDS_REVIEW");
  assert.equal(parsed.questions.length, 0);
  assert.equal(parsed.errorCode, "no_question_boundaries");
});

test("normalized exact hash treats punctuation/case spacing deterministically only", () => {
  const a = parsePyqQuestionsFromText("1. Explain deadlock prevention in operating systems.").questions[0];
  const b = parsePyqQuestionsFromText("Q1.   EXPLAIN deadlock prevention in operating systems!").questions[0];
  assert.ok(a);
  assert.ok(b);
  assert.equal(a.sourceTextHash, b.sourceTextHash);
  assert.equal(normalizeQuestionTextForHash("Explain deadlock prevention in operating systems!"), "explain deadlock prevention in operating systems");
});

test("PYQ extraction path has an explicit no-AI/provider regression", () => {
  assert.equal(PYQ_QUESTION_EXTRACTOR_VERSION, "pyq-deterministic-v1");
  const extractionSource = readFileSync("src/features/pyqs/question-extraction.ts", "utf8");
  const coreSource = readFileSync("src/features/pyqs/question-core.ts", "utf8");
  const combined = `${extractionSource}\n${coreSource}`;
  assert.doesNotMatch(combined, /\b(openai|gemini|groq|openrouter|embedding|embeddings|vector|rag|llm)\b/i);
  assert.doesNotMatch(combined, /extractDocument|ocrProvider|ocr_provider|providerChain/i);
  assert.match(combined, /extractPdfText/);
});
