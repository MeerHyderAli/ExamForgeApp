import "server-only";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ProfileWithAcademics, SubjectWithModules } from "@/types";

import {
  filterMySemesterSubjects,
  loadMySemesterSummary,
  parseMySemesterFilter,
  type MySemesterDeps,
} from "../summary";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHEME = U(1), BRANCH = U(2), SEM = U(3), OTHER_SCHEME = U(4), OTHER_BRANCH = U(5), OTHER_SEM = U(6);
const DS = U(10), OS = U(20), INACTIVE = U(30), FOREIGN = U(40);
const DS_M1 = U(11), OS_M1 = U(21);

function subject(input: { id: string; name: string; code: string | null; active?: boolean; scheme?: string; branch?: string; semester?: string; modules?: number }): SubjectWithModules {
  const id = input.id;
  return {
    id,
    scheme_id: input.scheme ?? SCHEME,
    branch_id: input.branch ?? BRANCH,
    semester_id: input.semester ?? SEM,
    name: input.name,
    code: input.code,
    credits: 4,
    is_active: input.active ?? true,
    created_at: "2026-09-01T00:00:00Z",
    modules: Array.from({ length: input.modules ?? 1 }, (_, index) => ({
      id: id === DS ? DS_M1 : id === OS ? OS_M1 : U(100 + index),
      subject_id: id,
      name: `Module ${index + 1}`,
      number: index + 1,
      is_active: true,
      created_at: "2026-09-01T00:00:00Z",
    })),
  };
}

const profile = {
  id: U(500),
  email: "student@example.test",
  full_name: "Student",
  role: "student",
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEM,
  onboarding_completed: true,
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
  academic: {
    scheme: { id: SCHEME, name: "2022 Scheme", year: 2022, is_active: true, created_at: "2026-09-01T00:00:00Z" },
    branch: { id: BRANCH, name: "Computer Science", code: "CSE", is_active: true, created_at: "2026-09-01T00:00:00Z" },
    semester: { id: SEM, scheme_id: SCHEME, branch_id: BRANCH, number: 3, is_active: true, created_at: "2026-09-01T00:00:00Z" },
  },
} as ProfileWithAcademics;

const mixedSubjects = [
  subject({ id: DS, name: "Data Structures", code: "BCS301", modules: 2 }),
  subject({ id: OS, name: "Operating Systems", code: "BCS302" }),
  subject({ id: INACTIVE, name: "Inactive", code: "BCS399", active: false }),
  subject({ id: FOREIGN, name: "Foreign", code: "BXX101", scheme: OTHER_SCHEME, branch: OTHER_BRANCH, semester: OTHER_SEM }),
];

function deps(overrides: Partial<MySemesterDeps> = {}): MySemesterDeps {
  return {
    async listSubjects() {
      return mixedSubjects;
    },
    async loadResourceCounts() {
      return {
        notes: new Map([[DS, 2]]),
        pyqs: new Map([[DS, 1], [OS, 3]]),
        importantQuestions: new Map([[OS, 5]]),
        answers: new Map([[DS, 4]]),
      };
    },
    async loadStudyPlan() {
      return {
        taskCounts: new Map([[DS, 2]]),
        completedCounts: new Map([[DS, 1]]),
        nextTaskTitles: new Map([[DS, "Review arrays"]]),
        degraded: false,
      };
    },
    async loadPerformance() {
      return {
        performanceBySubject: new Map([[DS, { attemptedQuizzes: 3, accuracy: 80, status: "strong" }]]),
        readinessBySubject: new Map([[DS, { status: "READY", label: "Ready" }]]),
      };
    },
    ...overrides,
  };
}

describe("Phase 39 My Semester summary", () => {
  it("parses filter query params safely without changing academic scope", () => {
    assert.equal(parseMySemesterFilter({ filter: "pyqs" }), "pyqs");
    assert.equal(parseMySemesterFilter({ filter: ["study-tasks", "pyqs"] }), "study-tasks");
    assert.equal(parseMySemesterFilter({ filter: "../../semester" }), "all");
    assert.equal(parseMySemesterFilter({ scheme: OTHER_SCHEME, branch: OTHER_BRANCH, semester: OTHER_SEM }), "all");
  });

  it("derives academic scope from the profile and excludes inactive/cross-scope subjects", async () => {
    const result = await loadMySemesterSummary({ db: {} as never, user: { id: U(900) }, profile }, deps());
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok && result.summary.subjects.map((subject) => subject.subject.id), [DS, OS]);
    assert.equal(result.ok && result.summary.academic.schemeName, "2022 Scheme");
    assert.equal(result.ok && result.summary.totals.subjectCount, 2);
  });

  it("composes resource, study-plan, performance and readiness summaries in bounded batch sources", async () => {
    const calls: string[] = [];
    const result = await loadMySemesterSummary({ db: {} as never, user: { id: U(901) }, profile }, deps({
      async listSubjects(...args) { calls.push("subjects"); return deps().listSubjects(...args); },
      async loadResourceCounts(...args) { calls.push("resources"); return deps().loadResourceCounts(...args); },
      async loadStudyPlan(...args) { calls.push("studyPlan"); return deps().loadStudyPlan(...args); },
      async loadPerformance(...args) { calls.push("performance"); return deps().loadPerformance(...args); },
    }));
    assert.equal(result.ok, true);
    const summary = result.ok ? result.summary : null;
    assert.deepEqual(calls.sort(), ["performance", "resources", "studyPlan", "subjects"].sort());
    assert.equal(summary!.subjects.find((subject) => subject.subject.id === DS)!.notes.count, 2);
    assert.equal(summary!.subjects.find((subject) => subject.subject.id === OS)!.pyqs.count, 3);
    assert.equal(summary!.subjects.find((subject) => subject.subject.id === DS)!.studyPlan.nextTaskTitle, "Review arrays");
    assert.equal(summary!.subjects.find((subject) => subject.subject.id === DS)!.performance?.accuracy, 80);
    assert.equal(summary!.subjects.find((subject) => subject.subject.id === DS)!.readiness?.label, "Ready");
    assert.equal(summary!.totals.subjectsWithNotes, 1);
    assert.equal(summary!.totals.subjectsWithPyqs, 2);
    assert.equal(summary!.totals.subjectsWithImportantQuestions, 1);
    assert.equal(summary!.totals.subjectsWithAnswers, 1);
    assert.equal(summary!.totals.subjectsWithStudyTasks, 1);
  });

  it("supports factual filters over the already-loaded subject summaries", async () => {
    const result = await loadMySemesterSummary({ db: {} as never, user: { id: U(902) }, profile }, deps());
    assert.equal(result.ok, true);
    const subjects = result.ok ? result.summary.subjects : [];
    assert.deepEqual(filterMySemesterSubjects(subjects, "all").map((subject) => subject.subject.id), [DS, OS]);
    assert.deepEqual(filterMySemesterSubjects(subjects, "notes").map((subject) => subject.subject.id), [DS]);
    assert.deepEqual(filterMySemesterSubjects(subjects, "important-questions").map((subject) => subject.subject.id), [OS]);
    assert.deepEqual(filterMySemesterSubjects(subjects, "study-tasks").map((subject) => subject.subject.id), [DS]);
  });

  it("degrades unavailable domains without fabricating zero counts", async () => {
    const result = await loadMySemesterSummary({ db: {} as never, user: { id: U(903) }, profile }, deps({
      async loadResourceCounts() {
        return { notes: null, pyqs: new Map(), importantQuestions: null, answers: new Map() };
      },
      async loadStudyPlan() { return null; },
      async loadPerformance() { return null; },
    }));
    assert.equal(result.ok, true);
    const ds = result.ok ? result.summary.subjects[0] : null;
    assert.equal(ds!.notes.count, null);
    assert.equal(ds!.pyqs.count, 0);
    assert.equal(ds!.studyPlan.count, null);
    assert.equal(ds!.performance, null);
    assert.equal(result.ok && result.summary.degraded.notes, true);
    assert.equal(result.ok && result.summary.degraded.performance, true);
  });

  it("summary payload contains no admin metadata, storage keys, R2 paths, provider names or other-user data", async () => {
    const result = await loadMySemesterSummary({ db: {} as never, user: { id: U(904) }, profile }, deps());
    assert.equal(result.ok, true);
    const json = JSON.stringify(result).toLowerCase();
    for (const forbidden of ["admin_notes", "storage_key", "r2://", "checksum", "source_url", "other-user", "openai", "gemini", "groq", "embedding"]) {
      assert.ok(!json.includes(forbidden), `${forbidden} leaked into My Semester summary`);
    }
  });
});
