import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { extractJson } from "../json";
import { buildExamPrompt } from "../prompts/exam";
import { buildLearnPrompt } from "../prompts/learn";
import { buildQuizPrompt } from "../prompts/quiz";
import { createMockProvider } from "../providers/mock";
import { examAnswerResponseSchema, learnAnswerResponseSchema } from "../schemas/answer";
import { quizResponseSchema, quizResponseSchemaFor } from "../schemas/quiz";
import type { AnswerRequest } from "../types";
import { validQuiz } from "./helpers";

const ctx = { scheme: "2022", branch: "CSE", semester: 3, subject: "Python Programming", module: "Module 1" };
const base: Omit<AnswerRequest, "marks" | "mode"> = { question: "Explain list comprehensions.", context: ctx };

describe("prompt builders", () => {
  it("exam prompt scales depth with marks and includes context + rules", () => {
    const p2 = buildExamPrompt({ ...base, marks: 2, mode: "exam" });
    const p10 = buildExamPrompt({ ...base, marks: 10, mode: "exam" });
    assert.match(p2.user, /MARKS: 2/);
    assert.match(p2.user, /concise/i);
    assert.match(p10.user, /MARKS: 10/);
    assert.match(p10.user, /detailed examination answer/i);
    assert.match(p10.user, /Subject: Python Programming/);
    assert.match(p10.user, /Module: Module 1/);
    assert.match(p10.system, /Do not claim the answer is an official VTU/);
    assert.match(p10.system, /Do not invent facts, formulas, or textbook references/);
    assert.match(p10.user, /Return ONLY a single JSON object/);
  });

  it("learn prompt focuses on fundamentals, examples, steps", () => {
    const p = buildLearnPrompt({ ...base, marks: 5, mode: "learn" });
    assert.match(p.system, /fundamentals/i);
    assert.match(p.system, /step by step/i);
    assert.match(p.system, /examples/i);
    assert.doesNotMatch(p.user, /MARKS:/);
    assert.match(p.user, /"summary"/);
  });

  it("quiz prompt states difficulty, exact count and output shape", () => {
    const p = buildQuizPrompt({ difficulty: "hard", questionCount: 10, context: ctx });
    assert.match(p.user, /DIFFICULTY: hard/);
    assert.match(p.user, /NUMBER OF QUESTIONS: 10/);
    assert.match(p.user, /exactly 10 items/);
    assert.match(p.system, /ZERO-BASED index/);
  });

  it("collapses whitespace and caps oversized questions", () => {
    const p = buildExamPrompt({ ...base, question: "a   b\n\n c" + "x".repeat(5000), marks: 5, mode: "exam" });
    assert.match(p.user, /a b cx+/);
    assert.ok(p.user.length < 4500);
  });
});

describe("JSON extraction", () => {
  it("handles raw, fenced and embedded JSON", () => {
    assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
    assert.deepEqual(extractJson('Here:\n```json\n{"a":1}\n```\nThanks'), { a: 1 });
    assert.deepEqual(extractJson('Sure. {"a":{"b":[1,2]}} bye'), { a: { b: [1, 2] } });
    assert.equal(extractJson("nothing here"), undefined);
    assert.equal(extractJson("{broken"), undefined);
  });
});

describe("response schemas", () => {
  it("validates exam/learn answers and rejects shape violations", () => {
    assert.ok(examAnswerResponseSchema.safeParse({ title: "t", content: "x".repeat(30), keyPoints: ["k"], estimatedMarksCoverage: 0.5 }).success);
    assert.ok(!examAnswerResponseSchema.safeParse({ title: "t", content: "short", keyPoints: ["k"] }).success);
    assert.ok(!examAnswerResponseSchema.safeParse({ title: "t", content: "x".repeat(30), keyPoints: [], estimatedMarksCoverage: 2 }).success);
    assert.ok(learnAnswerResponseSchema.safeParse({ title: "t", content: "x".repeat(30), keyPoints: ["k"], summary: "s" }).success);
    assert.ok(!learnAnswerResponseSchema.safeParse({ title: "t", content: "x".repeat(30), keyPoints: ["k"] }).success);
  });

  it("validates quizzes: 4 distinct options, index 0–3, exact count", () => {
    assert.ok(quizResponseSchema.safeParse(JSON.parse(validQuiz(5))).success);
    assert.ok(quizResponseSchemaFor(5).safeParse(JSON.parse(validQuiz(5))).success);
    assert.ok(!quizResponseSchemaFor(5).safeParse(JSON.parse(validQuiz(4))).success);
    const q = JSON.parse(validQuiz(1));
    q.questions[0].correctAnswer = 4;
    assert.ok(!quizResponseSchema.safeParse(q).success);
    q.questions[0].correctAnswer = 0;
    q.questions[0].options = ["A", "a", "B", "C"];
    assert.ok(!quizResponseSchema.safeParse(q).success);
    q.questions[0].options = ["A", "B", "C"];
    assert.ok(!quizResponseSchema.safeParse(q).success);
  });
});

describe("mock provider", () => {
  const mock = createMockProvider();
  const signal = new AbortController().signal;

  it("produces schema-valid exam, learn and quiz payloads from real prompts", async () => {
    const exam = await mock.complete({ messages: buildExamPrompt({ ...base, marks: 5, mode: "exam" }), json: true, signal });
    assert.ok(examAnswerResponseSchema.safeParse(JSON.parse(exam.text)).success);
    const learn = await mock.complete({ messages: buildLearnPrompt({ ...base, marks: 5, mode: "learn" }), json: true, signal });
    assert.ok(learnAnswerResponseSchema.safeParse(JSON.parse(learn.text)).success);
    const quiz = await mock.complete({ messages: buildQuizPrompt({ difficulty: "easy", questionCount: 10, context: ctx }), json: true, signal });
    assert.ok(quizResponseSchemaFor(10).safeParse(JSON.parse(quiz.text)).success);
  });
});
