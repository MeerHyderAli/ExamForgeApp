import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { moduleOptionsFor, searchFiltersToQuery } from "../filters";
import { loadAcademicSearch, type AcademicSearchDeps } from "../search";
import type { ProfileWithAcademics, StudentImportantQuestion, StudentPyqFile, SubjectWithModules } from "@/types";
import type { StudentSafeDocument } from "@/types/document";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHEME = U(1);
const BRANCH = U(2);
const SEMESTER = U(3);
const SUBJECT = U(4);
const MODULE = U(5);
const FOREIGN_SUBJECT = U(6);
const FOREIGN_MODULE = U(7);
const USER = U(8);

const profile = {
  id: USER,
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEMESTER,
  academic: {
    scheme: { id: SCHEME, name: "2022 Scheme", year: 2022, is_active: true, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
    branch: { id: BRANCH, name: "Computer Science", code: "CSE", is_active: true, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
    semester: { id: SEMESTER, scheme_id: SCHEME, branch_id: BRANCH, number: 3, is_active: true, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
  },
} as unknown as ProfileWithAcademics;

const subject = {
  id: SUBJECT,
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEMESTER,
  name: "Data Structures",
  code: "BCS301",
  credits: 4,
  is_active: true,
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
  modules: [{ id: MODULE, subject_id: SUBJECT, name: "Stacks", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" }],
} as unknown as SubjectWithModules;

const inactiveSubject = { ...subject, id: U(40), name: "Data Mining", is_active: false, modules: [] } as unknown as SubjectWithModules;
const foreignSubject = { ...subject, id: FOREIGN_SUBJECT, branch_id: U(99), semester_id: U(98), name: "Data Leak", modules: [{ id: FOREIGN_MODULE, subject_id: FOREIGN_SUBJECT, name: "Foreign", number: 1, is_active: true }] } as unknown as SubjectWithModules;

const note = {
  id: U(9),
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEMESTER,
  subject_id: SUBJECT,
  module_id: MODULE,
  document_type: "syllabus",
  title: "Data Structures Notes",
  description: "Stack and queue resource",
  mime_type: "application/pdf",
  file_size: 1200,
  exam_session: null,
  exam_year: null,
  source_type: "official",
  source_name: "Department",
  created_at: "2026-09-03T00:00:00Z",
  updated_at: "2026-09-03T00:00:00Z",
  resource_access: "CORE",
} as StudentSafeDocument;

const premiumNote = { ...note, id: U(19), title: "Premium Data Workbook", resource_access: "PREMIUM" } as StudentSafeDocument;
const crossScopeNote = { ...note, id: U(20), scheme_id: U(90), title: "Data Admin Storage r2://secret storage_key" } as StudentSafeDocument;

const pyq = {
  id: U(10),
  collection_id: U(11),
  branch_id: BRANCH,
  branch_code: "CSE",
  branch_name: "Computer Science",
  exam_year: 2024,
  exam_session: "jan",
  collection_title: "Data Structures January 2024",
  original_filename: "data-structures.pdf",
  title: "Data Structures PYQ",
  mime_type: "application/pdf",
  file_size: 2000,
  scheme_id: SCHEME,
  scheme_name: "2022 Scheme",
  semester_id: SEMESTER,
  semester_number: 3,
  subject_id: SUBJECT,
  subject_name: "Data Structures",
  subject_code: "BCS301",
  source_name: null,
  description: null,
  created_at: "2026-09-04T00:00:00Z",
  updated_at: "2026-09-04T00:00:00Z",
} as StudentPyqFile;
const crossScopePyq = { ...pyq, id: U(21), semester_id: U(91), title: "Data Wrong Semester" } as StudentPyqFile;

const iq = {
  id: U(12),
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEMESTER,
  subject_id: SUBJECT,
  module_id: MODULE,
  question: "Explain data stack operations",
  marks: 10,
  priority: "important",
  created_at: "2026-09-05T00:00:00Z",
  updated_at: "2026-09-05T00:00:00Z",
} as StudentImportantQuestion;
const crossScopeIq = { ...iq, id: U(22), branch_id: U(92), question: "Data wrong branch" } as StudentImportantQuestion;

const answer = {
  id: U(13),
  question: "What is a data stack?",
  marks: 5,
  mode: "exam",
  created_at: "2026-09-06T00:00:00Z",
  subject_id: SUBJECT,
  module_id: MODULE,
  subject: { id: SUBJECT, name: "Data Structures", code: "BCS301" },
  module: { id: MODULE, name: "Stacks", number: 1 },
};
const otherScopeAnswer = { ...answer, id: U(23), question: "Data from another semester", subject_id: FOREIGN_SUBJECT, module_id: FOREIGN_MODULE };

function deps(overrides: Partial<AcademicSearchDeps> = {}): AcademicSearchDeps {
  return {
    async listSubjects() { return [subject, inactiveSubject, foreignSubject]; },
    async listNotes() { return [note, premiumNote, crossScopeNote]; },
    async listPyqs() { return [pyq, crossScopePyq]; },
    async listImportantQuestions() { return [iq, crossScopeIq]; },
    async listAnswers() { return [answer, otherScopeAnswer]; },
    ...overrides,
  };
}

function ctx() {
  return { db: {} as never, user: { id: USER }, profile };
}

describe("Phase 40 academic search service", () => {
  it("composes scoped student-visible result types and excludes inactive/cross-scope rows defensively", async () => {
    const state = await loadAcademicSearch(ctx(), { q: "data" }, deps());
    assert.equal(state.kind, "results");
    assert.deepEqual(new Set(state.results.map((r) => r.type)), new Set(["subject", "note", "pyq", "important-question", "answer"]));
    assert.ok(state.results.some((r) => r.title === "Premium Data Workbook" && r.resourceAccess === "PREMIUM"), "visible premium metadata stays represented without storage access");
    assert.ok(state.results.every((r) => !/storage_key|r2:\/\/|admin/i.test(JSON.stringify(r))), "private storage/admin metadata must not leak");
    assert.ok(!state.results.some((r) => /Leak|Wrong Semester|wrong branch|another semester/.test(r.title)), "cross-scope candidates are dropped");
    assert.ok(!state.results.some((r) => r.title.includes("Data Mining")), "inactive subjects are dropped");
  });

  it("rejects cross-scope and malformed subject/module filters instead of broadening the search", async () => {
    const foreign = await loadAcademicSearch(ctx(), { q: "data", subject: FOREIGN_SUBJECT }, deps());
    assert.equal(foreign.kind, "invalid-filter");
    assert.equal(foreign.results.length, 0);

    const malformed = await loadAcademicSearch(ctx(), { q: "data", subject: "not-a-uuid" }, deps());
    assert.equal(malformed.kind, "invalid-filter");
    assert.equal(malformed.results.length, 0);
  });

  it("applies resource type, subject, module, year and session filters server-side", async () => {
    const calls: string[] = [];
    const state = await loadAcademicSearch(ctx(), { q: "data", type: "pyqs", subject: SUBJECT, year: "2024", session: "january" }, deps({
      async listNotes() { calls.push("notes"); return []; },
      async listPyqs(_ctx, _scope, filters) {
        calls.push(`pyqs:${filters.subjectId}:${filters.examYear}:${filters.examSession}`);
        return [pyq];
      },
      async listImportantQuestions() { calls.push("iq"); return []; },
      async listAnswers() { calls.push("answers"); return []; },
    }));
    assert.deepEqual(calls, [`pyqs:${SUBJECT}:2024:jan`]);
    assert.equal(state.results.length, 1);
    assert.equal(state.results[0].type, "pyq");

    const alias = await loadAcademicSearch(ctx(), { q: "data", type: "pyq", subject: SUBJECT, examYear: "2024", examSession: "january" }, deps({
      async listPyqs(_ctx, _scope, filters) {
        assert.equal(filters.examYear, 2024);
        assert.equal(filters.examSession, "jan");
        return [pyq];
      },
    }));
    assert.equal(alias.results[0].type, "pyq");

    const modulePyq = await loadAcademicSearch(ctx(), { q: "data", type: "pyq", subject: SUBJECT, module: MODULE }, deps());
    assert.equal(modulePyq.results.length, 0, "PYQs do not pretend to support module-level search");
  });

  it("normalizes stale module and PYQ-only URL state without broadening scope", async () => {
    const staleModule = await loadAcademicSearch(ctx(), { q: "data", subject: SUBJECT, module: FOREIGN_MODULE }, deps());
    assert.equal(staleModule.kind, "results");
    assert.equal(staleModule.filters.subjectId, SUBJECT);
    assert.equal(staleModule.filters.moduleId, null);
    assert.ok(staleModule.results.length > 0);
    assert.ok(staleModule.results.every((result) => result.subjectId === SUBJECT), "stale module is cleared only inside the valid subject scope");

    const calls: string[] = [];
    const noteState = await loadAcademicSearch(ctx(), { q: "data", type: "note", year: "2024", session: "jan" }, deps({
      async listNotes(_ctx, _scope, filters) { calls.push(`notes:${filters.subjectId}:${filters.moduleId}`); return [note]; },
      async listPyqs() { calls.push("pyqs"); return [pyq]; },
      async listImportantQuestions() { calls.push("iq"); return [iq]; },
      async listAnswers() { calls.push("answers"); return [answer]; },
    }));
    assert.deepEqual(calls, ["notes:null:null"]);
    assert.equal(noteState.filters.examYear, null);
    assert.equal(noteState.filters.examSession, null);
    assert.equal(noteState.results.every((result) => result.type === "note"), true);
  });

  it("keeps module options dependent on a selected subject", () => {
    const subjectOptions = [{ id: SUBJECT, name: "Data Structures", code: "BCS301", order: 0, modules: [{ id: MODULE, name: "Stacks", number: 1, subjectId: SUBJECT }] }];
    assert.deepEqual(moduleOptionsFor(subjectOptions, null), [], "module-only search state must not be offered");
    assert.deepEqual(moduleOptionsFor(subjectOptions, SUBJECT).map((m) => m.id), [MODULE]);
    assert.deepEqual(moduleOptionsFor(subjectOptions, FOREIGN_SUBJECT), []);
  });

  it("serializes stable canonical search links for clear actions", () => {
    const filters = {
      q: "data",
      normalizedQ: "data",
      type: "pyq" as const,
      subjectId: SUBJECT,
      moduleId: MODULE,
      examYear: 2024,
      examSession: "jan" as const,
      page: 3,
      pageSize: 20,
    };
    assert.equal(searchFiltersToQuery(filters, { subjectId: null }), "?q=data&type=pyq&year=2024&session=jan&page=3");
    assert.equal(searchFiltersToQuery(filters, { type: "note", page: 1 }), `?q=data&type=note&subject=${SUBJECT}&module=${MODULE}`);
    assert.equal(searchFiltersToQuery(filters, { moduleId: null, page: 1 }), `?q=data&type=pyq&subject=${SUBJECT}&year=2024&session=jan`);
  });

  it("enforces bounded pagination and reports hasMore without a total count", async () => {
    const many = Array.from({ length: 55 }, (_, index) => ({ ...subject, id: U(100 + index), name: `Subject Data ${String(index).padStart(2, "0")}`, code: `BCS${index}` })) as SubjectWithModules[];
    const state = await loadAcademicSearch(ctx(), { q: "subject data", type: "subject", pageSize: "50" }, deps({ async listSubjects() { return many; } }));
    assert.equal(state.results.length, 50);
    assert.equal(state.pageInfo.hasMore, true);
    assert.equal(state.pageInfo.windowCount, 55);

    const page2 = await loadAcademicSearch(ctx(), { q: "subject data", type: "subject", page: "2", pageSize: "50" }, deps({ async listSubjects() { return many; } }));
    assert.equal(page2.results.length, 5);
    assert.equal(page2.pageInfo.hasMore, false);
  });

  it("returns honest no-query, invalid-query and unavailable states", async () => {
    assert.equal((await loadAcademicSearch(ctx(), {}, deps())).kind, "no-query");
    const short = await loadAcademicSearch(ctx(), { q: "a" }, deps());
    assert.equal(short.kind, "invalid-query");
    assert.match(short.message ?? "", /at least 2/);

    const unavailable = await loadAcademicSearch(ctx(), { q: "data" }, deps({ async listSubjects() { throw new Error("SQLSTATE 42501 private detail"); } }));
    assert.equal(unavailable.kind, "error");
    assert.doesNotMatch(unavailable.message ?? "", /SQLSTATE|private detail/);
  });
});
