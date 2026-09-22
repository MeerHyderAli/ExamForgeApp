import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { PYQ_EXTRACTION_LIMITS } from "@/features/pyqs/extraction-constants";
import { normalizeQuestionTextForHash, parsePyqQuestionsFromText, PYQ_QUESTION_EXTRACTOR_VERSION } from "@/features/pyqs/question-extraction";
import { extractPdfText } from "@/lib/extraction/pdf";
import { ExtractionError } from "@/lib/extraction/types";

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

test("representative synthetic fixtures cover numbering, whitespace, sections, pages and noise", () => {
  const fixtures = [
    { name: "standard numbered", text: "1. Explain process management in detail.\n2. Explain memory management in detail.", labels: ["1", "2"] },
    { name: "number parenthesis", text: "1) Explain cache memory hierarchy.\n2) Explain memory mapped I/O.", labels: ["1", "2"] },
    { name: "q format", text: "Q1 What is a database transaction?\nQ2. Explain ACID properties.", labels: ["Q1", "Q2"] },
    { name: "sub question", text: "1(a) Explain normalization with examples.\n1 (b) Explain denormalization tradeoffs.", labels: ["1(a)", "1(b)"] },
    { name: "multiple sections", text: "SECTION A\n1. Explain graph traversal.\nSECTION B\n2. Explain shortest path algorithms.", labels: ["1", "2"], sections: ["SECTION A", "SECTION B"] },
    { name: "marks", text: "1. Explain indexing in DBMS. (10 Marks)\n2. Explain hashing in DBMS. [5]", labels: ["1", "2"], marks: [10, 5] },
    { name: "multi page question", text: "1. Explain operating system services.\nInclude process, memory and file management.\fContinue the same answer with security services.\n2. Explain system calls.", labels: ["1", "2"], pages: [[1, 2], [2, 2]] },
    { name: "new page question", text: "1. Explain CPU scheduling.\f2. Explain deadlocks.", labels: ["1", "2"], pages: [[1, 1], [2, 2]] },
    { name: "blank lines", text: "\n\n1. Explain trees.\n\n\n2. Explain graphs.\n", labels: ["1", "2"] },
    { name: "header footer noise", text: "ExamForge Synthetic University\nUSN: __________\n1. Explain paging.\nPage 1 of 2\fExamForge Synthetic University\nDate: 01-01-2026\n2. Explain segmentation.\nPage 2 of 2", labels: ["1", "2"] },
    { name: "unicode whitespace", text: "1. Explain fault‑tolerance in distributed systems.\nQ2. Explain “consensus” and leader election.\t(10 Marks)", labels: ["1", "Q2"], marks: [null, 10] },
    { name: "mixed numbering", text: "1. Explain SQL joins.\nQ2 Explain relational algebra.\n3) Explain query optimization.\n4 (a) Explain transactions.", labels: ["1", "Q2", "3", "4(a)"] },
  ];

  for (const fixture of fixtures) {
    const parsed = parsePyqQuestionsFromText(fixture.text);
    assert.equal(parsed.status, "COMPLETED", fixture.name);
    assert.deepEqual(parsed.questions.map((q) => q.questionLabel), fixture.labels, fixture.name);
    if (fixture.sections) assert.deepEqual(parsed.questions.map((q) => q.section), fixture.sections, fixture.name);
    if (fixture.marks) assert.deepEqual(parsed.questions.map((q) => q.marks), fixture.marks, fixture.name);
    if (fixture.pages) assert.deepEqual(parsed.questions.map((q) => [q.pageStart, q.pageEnd]), fixture.pages, fixture.name);
    for (const q of parsed.questions) assert.doesNotMatch(q.questionText, /USN|Page \d|Synthetic University|Date:/i, fixture.name);
  }
});

test("ambiguous duplicate labels produce NEEDS_REVIEW instead of fabricated certainty", () => {
  const parsed = parsePyqQuestionsFromText(`SECTION A\n1. Explain process scheduling in detail.\n1. Explain process scheduling again with a diagram.`);
  assert.equal(parsed.status, "NEEDS_REVIEW");
  assert.equal(parsed.errorCode, "ambiguous_duplicate_labels");
  assert.equal(parsed.questions.length, 2);
  assert.equal(parsed.questions.every((q) => q.extractionState === "NEEDS_REVIEW"), true);
});

test("ambiguous numbering without question text remains NEEDS_REVIEW", () => {
  const parsed = parsePyqQuestionsFromText("1.\n2.\n3.\nGeneral instructions only.");
  assert.equal(parsed.status, "NEEDS_REVIEW");
  assert.equal(parsed.questions.length, 0);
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

test("corrupt PDF bytes fail with a typed deterministic error", async () => {
  await assert.rejects(
    () => extractPdfText(new TextEncoder().encode("not a pdf"), { maxPages: PYQ_EXTRACTION_LIMITS.maxPages }),
    (error) => error instanceof ExtractionError && error.code === "invalid_document"
  );
});

test("extraction limits are explicit and bounded", () => {
  assert.equal(PYQ_EXTRACTION_LIMITS.maxPdfBytes, 20 * 1024 * 1024);
  assert.equal(PYQ_EXTRACTION_LIMITS.maxPages, 80);
  assert.equal(PYQ_EXTRACTION_LIMITS.maxExtractedTextCharacters, 500_000);
  assert.equal(PYQ_EXTRACTION_LIMITS.maxQuestions, 250);
  assert.equal(PYQ_EXTRACTION_LIMITS.bulkBatchMaxFiles, 10);
});

test("PYQ extraction path has an explicit no-AI/provider regression", () => {
  assert.equal(PYQ_QUESTION_EXTRACTOR_VERSION, "pyq-deterministic-v1");
  const extractionSource = readFileSync("src/features/pyqs/question-extraction.ts", "utf8");
  const coreSource = readFileSync("src/features/pyqs/question-core.ts", "utf8");
  const constantsSource = readFileSync("src/features/pyqs/extraction-constants.ts", "utf8");
  const combined = `${extractionSource}\n${coreSource}\n${constantsSource}`;
  assert.doesNotMatch(combined, /\b(openai|gemini|groq|openrouter|embedding|embeddings|vector|rag|llm)\b/i);
  assert.doesNotMatch(combined, /extractDocument|ocrProvider|ocr_provider|providerChain/i);
  for (const logLine of coreSource.split("\n").filter((line) => line.includes("ctx.log"))) {
    assert.doesNotMatch(logLine, /question_text|questionText|storage_key|storageKey|signedUrl|pdfText/i);
  }
  assert.match(combined, /extractPdfText/);
});
