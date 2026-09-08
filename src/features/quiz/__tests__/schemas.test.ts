import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { quizConfigSchema, quizSubmissionSchema } from "../schemas";

const uuid = "11111111-1111-4111-8111-111111111111";

describe("quiz schemas", () => {
  it("accepts a valid config", () => {
    const r = quizConfigSchema.safeParse({ subjectId: uuid, moduleId: uuid, difficulty: "medium", questionCount: 5 });
    assert.ok(r.success);
  });
  it("rejects bad difficulty / count / ids", () => {
    assert.ok(!quizConfigSchema.safeParse({ subjectId: uuid, moduleId: uuid, difficulty: "insane", questionCount: 5 }).success);
    assert.ok(!quizConfigSchema.safeParse({ subjectId: uuid, moduleId: uuid, difficulty: "easy", questionCount: 7 }).success);
    assert.ok(!quizConfigSchema.safeParse({ subjectId: "x", moduleId: uuid, difficulty: "easy", questionCount: 10 }).success);
    assert.ok(!quizConfigSchema.safeParse({ subjectId: uuid, difficulty: "easy", questionCount: 10 }).success);
  });
  it("submission: null = unanswered, indexes 0–3 only", () => {
    assert.ok(quizSubmissionSchema.safeParse({ quizId: uuid, answers: [0, null, 3] }).success);
    assert.ok(!quizSubmissionSchema.safeParse({ quizId: uuid, answers: [4] }).success);
    assert.ok(!quizSubmissionSchema.safeParse({ quizId: uuid, answers: [-1] }).success);
    assert.ok(!quizSubmissionSchema.safeParse({ quizId: uuid, answers: [1.5] }).success);
    assert.ok(!quizSubmissionSchema.safeParse({ quizId: uuid, answers: [] }).success);
    assert.ok(!quizSubmissionSchema.safeParse({ quizId: "nope", answers: [0] }).success);
  });
});
