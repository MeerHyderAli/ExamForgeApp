import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getAcademicSearchDestination, isInternalAcademicDestination } from "../destinations";
import { parseAcademicSearchParams } from "../filters";
import { normalizeSearchQuery, normalizeSearchText, SEARCH_QUERY_MAX_LENGTH } from "../normalize";
import { scoreSearchFields, sortAcademicSearchResults } from "../ranking";
import type { AcademicSearchResult, SearchSubjectOption } from "../types";

const S1 = "00000000-0000-4000-8000-000000000001";
const M1 = "00000000-0000-4000-8000-000000000002";
const BAD = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const subjects: SearchSubjectOption[] = [
  { id: S1, name: "Data Structures", code: "BCS301", order: 0, modules: [{ id: M1, name: "Stacks", number: 1, subjectId: S1 }] },
];

function result(id: string, title: string, score: number): AcademicSearchResult {
  return {
    id,
    type: "subject",
    title,
    description: null,
    href: `/subjects/${id}`,
    subjectId: id,
    subjectName: title,
    subjectCode: null,
    moduleId: null,
    moduleName: null,
    moduleNumber: null,
    schemeName: null,
    branchName: null,
    semesterNumber: null,
    examYear: null,
    examSession: null,
    createdAt: "2026-09-01T00:00:00Z",
    resourceAccess: null,
    documentType: null,
    score,
    tieBreaker: title,
  };
}

describe("Phase 40 search normalization and filters", () => {
  it("normalizes whitespace, casing, unicode variants and punctuation deterministically", () => {
    assert.equal(normalizeSearchText("  Café\u0301---OPERATING   System!! "), "cafe operating system");
    assert.equal(normalizeSearchText("DATA___STRUCTURES"), "data structures");
    assert.equal(normalizeSearchText("%%%___!!!"), "");
  });

  it("rejects empty, too-short and oversized queries without throwing", () => {
    assert.deepEqual(normalizeSearchQuery("   "), { ok: false, raw: "", normalized: "", reason: "empty" });
    assert.deepEqual(normalizeSearchQuery("a"), { ok: false, raw: "a", normalized: "a", reason: "too_short" });
    const long = "a".repeat(SEARCH_QUERY_MAX_LENGTH + 1);
    const parsed = normalizeSearchQuery(long);
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.equal(parsed.reason, "too_long");
  });

  it("parses aliases and validates subject/module filters against the authorized tree", () => {
    const parsed = parseAcademicSearchParams({ q: "data", type: "important_questions", subject: S1, module: M1, pageSize: "999" }, subjects);
    assert.equal(parsed.invalidFilter, false);
    assert.equal(parsed.filters.type, "important-question");
    assert.equal(parsed.filters.subjectId, S1);
    assert.equal(parsed.filters.moduleId, M1);
    assert.equal(parsed.filters.pageSize, 50);

    const foreign = parseAcademicSearchParams({ q: "data", subject: BAD }, subjects);
    assert.equal(foreign.invalidFilter, true);
    assert.equal(foreign.filters.subjectId, null);
  });
});

describe("Phase 40 deterministic ranking and destinations", () => {
  it("scores exact before prefix, prefix before token and token before substring", () => {
    assert.equal(scoreSearchFields("data structures", ["Data Structures"]).kind, "exact");
    assert.equal(scoreSearchFields("data", ["Data Structures"]).kind, "prefix");
    assert.equal(scoreSearchFields("structures data", ["Data Structures"]).kind, "token");
    assert.equal(scoreSearchFields("truct", ["Data Structures"]).kind, "substring");
  });

  it("sorts deterministically using score, type order, tie breaker and id", () => {
    const sorted = sortAcademicSearchResults([
      { ...result("b", "Beta", 100), type: "answer", tieBreaker: "002" },
      { ...result("a", "Alpha", 400), type: "pyq", tieBreaker: "002" },
      { ...result("c", "Gamma", 400), type: "subject", tieBreaker: "001" },
    ]);
    assert.deepEqual(sorted.map((item) => item.id), ["c", "a", "b"]);
  });

  it("builds only canonical internal destinations", () => {
    const hrefs = [
      getAcademicSearchDestination({ type: "subject", id: S1 }),
      getAcademicSearchDestination({ type: "note", id: "doc", subjectId: S1, moduleId: M1, documentType: "syllabus" }),
      getAcademicSearchDestination({ type: "pyq", id: "paper", branchId: S1, schemeId: S1, semesterId: S1, subjectId: S1, examYear: 2024, examSession: "jan" }),
      getAcademicSearchDestination({ type: "important-question", id: "iq", subjectId: S1, moduleId: M1 }),
      getAcademicSearchDestination({ type: "answer", id: S1, subjectId: S1, moduleId: M1 }),
    ];
    assert.deepEqual(hrefs.map((href) => isInternalAcademicDestination(href)), [true, true, true, true, true]);
    assert.match(hrefs[0], /^\/subjects\//);
    assert.match(hrefs[1], /^\/student-corner\?/);
    assert.match(hrefs[2], /^\/pyqs\?/);
    assert.match(hrefs[3], /^\/important-questions\?/);
    assert.match(hrefs[4], /^\/answers\//);
  });
});
