import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { askSchema, questionProblem, QUESTION_MAX } from "../schemas";

const ids = { subjectId: "3d040c38-50f9-43fe-9af1-bd3aab30cc86", moduleId: "03ae019e-b464-4c12-a473-79454013400f" };
const q = "Explain the working principle of a semiconductor diode.";

describe("askSchema (server-authoritative validation)", () => {
  it("accepts a valid exam request", () => {
    const r = askSchema.safeParse({ mode: "exam", marks: 5, question: q, ...ids });
    assert.ok(r.success);
    assert.equal(r.data.mode === "exam" && r.data.marks, 5);
  });

  it("exam mode requires marks ∈ {2,5,10}", () => {
    for (const marks of [undefined, 3, 0, "5", 15]) {
      const r = askSchema.safeParse({ mode: "exam", marks, question: q, ...ids });
      assert.ok(!r.success, `marks=${String(marks)} should fail`);
      assert.ok(r.error.issues.some((i) => i.path[0] === "marks"));
    }
  });

  it("learn mode does not require marks and ignores whatever is sent", () => {
    assert.ok(askSchema.safeParse({ mode: "learn", question: q, ...ids }).success);
    assert.ok(askSchema.safeParse({ mode: "learn", marks: 7, question: q, ...ids }).success);
    assert.ok(askSchema.safeParse({ mode: "learn", marks: "nope", question: q, ...ids }).success);
  });

  it("rejects missing / malformed subject and module", () => {
    let r = askSchema.safeParse({ mode: "exam", marks: 5, question: q, moduleId: ids.moduleId });
    assert.ok(!r.success && r.error.issues.some((i) => i.path[0] === "subjectId"));
    r = askSchema.safeParse({ mode: "exam", marks: 5, question: q, subjectId: ids.subjectId, moduleId: "" });
    assert.ok(!r.success && r.error.issues.some((i) => i.path[0] === "moduleId"));
    r = askSchema.safeParse({ mode: "exam", marks: 5, question: q, subjectId: "1 OR 1=1", moduleId: ids.moduleId });
    assert.ok(!r.success);
  });

  it("rejects too-short, too-long and whitespace-only questions but allows real engineering questions", () => {
    assert.ok(!askSchema.safeParse({ mode: "exam", marks: 5, question: "short", ...ids }).success);
    assert.ok(!askSchema.safeParse({ mode: "exam", marks: 5, question: "          ", ...ids }).success);
    assert.ok(!askSchema.safeParse({ mode: "exam", marks: 5, question: "x".repeat(QUESTION_MAX + 1), ...ids }).success);
    const long = "Derive the expression for the output voltage of an op-amp integrator; include ∫v_in dt, R·C constants, and a C code snippet `for (i=0;i<n;i++)`.";
    assert.ok(askSchema.safeParse({ mode: "exam", marks: 10, question: long, ...ids }).success);
  });

  it("rejects unknown modes", () => {
    assert.ok(!askSchema.safeParse({ mode: "chat", marks: 5, question: q, ...ids }).success);
  });

  it("questionProblem mirrors the server rule for the client counter", () => {
    assert.match(questionProblem("hi") ?? "", /at least/);
    assert.equal(questionProblem(q), null);
  });
});
