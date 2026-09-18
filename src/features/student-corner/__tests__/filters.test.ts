/** Student Corner UI filter model (Phase 11A.2) — pure unit tests. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SubjectWithModules } from "@/types";
import type { StudentSafeDocument } from "@/types/document";

import { categoryFor, RESOURCE_CATEGORIES } from "../constants";
import { downloadFilename } from "../core";
import {
  applyResourceFilters,
  buildAcademicNames,
  countByType,
  DEFAULT_FILTERS,
  hasActiveResourceFilters,
  parseResourceFilters,
  resourceFiltersToQuery,
  searchText,
} from "../filters";
import { safeFilename } from "@/lib/storage/r2";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const M1 = "33333333-3333-4333-8333-333333333333";
const M2 = "44444444-4444-4444-8444-444444444444";
const FOREIGN = "99999999-9999-4999-8999-999999999999";

const subjects: SubjectWithModules[] = [
  { id: S1, name: "Data Structures", code: "BCS304", credits: null, scheme_id: "a", branch_id: "b", semester_id: "c", is_active: true, created_at: "", modules: [{ id: M1, name: "Trees", number: 3, subject_id: S1, is_active: true, created_at: "" }] },
  { id: S2, name: "Operating Systems", code: null, credits: null, scheme_id: "a", branch_id: "b", semester_id: "c", is_active: true, created_at: "", modules: [{ id: M2, name: "Scheduling", number: 2, subject_id: S2, is_active: true, created_at: "" }] },
];

let n = 0;
const doc = (o: Partial<StudentSafeDocument>): StudentSafeDocument => ({
  id: `d${++n}`,
  scheme_id: "a",
  branch_id: "b",
  semester_id: "c",
  subject_id: null,
  module_id: null,
  document_type: "syllabus",
  title: "Doc",
  description: null,
  mime_type: "application/pdf",
  file_size: 1000,
  exam_session: null,
  exam_year: null,
  source_type: "unknown",
  source_name: null,
  resource_access: "CORE",
  created_at: `2026-01-0${n}T00:00:00Z`,
  updated_at: "2026-01-01T00:00:00Z",
  ...o,
});

const semSyllabus = doc({ title: "VTU Semester 3 Complete Syllabus" });
const dsPyq = doc({ document_type: "pyq", subject_id: S1, title: "Question Paper", exam_year: 2024, exam_session: "dec" });
const dsIqMod = doc({ document_type: "important_questions", subject_id: S1, module_id: M1, title: "Important Questions – Trees" });
const osPyq = doc({ document_type: "pyq", subject_id: S2, title: "OS paper", exam_year: 2023, source_name: "Prof. Rao" });
const all = [semSyllabus, dsPyq, dsIqMod, osPyq];
const names = buildAcademicNames(subjects);
const ids = (d: StudentSafeDocument[]) => d.map((x) => x.id).sort();

describe("Student Corner filters", () => {
  it("7. All subjects shows semester-wide + subject + module resources", () => {
    assert.deepEqual(ids(applyResourceFilters(all, DEFAULT_FILTERS, names)), ids(all));
  });
  it("8. Subject filter: subject + its modules + semester-wide, never other subjects", () => {
    const r = applyResourceFilters(all, { ...DEFAULT_FILTERS, subjectId: S1 }, names);
    assert.deepEqual(ids(r), ids([semSyllabus, dsPyq, dsIqMod]));
  });
  it("9/10. Module filter: only that module — semester-wide and subject-level rows excluded", () => {
    const r = applyResourceFilters(all, { ...DEFAULT_FILTERS, subjectId: S1, moduleId: M1 }, names);
    assert.deepEqual(ids(r), [dsIqMod.id]);
  });
  it("12. Category filter", () => {
    assert.deepEqual(ids(applyResourceFilters(all, { ...DEFAULT_FILTERS, type: "pyq" }, names)), ids([dsPyq, osPyq]));
    assert.deepEqual(ids(applyResourceFilters(all, { ...DEFAULT_FILTERS, type: "syllabus" }, names)), [semSyllabus.id]);
  });
  it("11. Search is case-insensitive over title, description, subject, module, year, session and source", () => {
    const q = (s: string) => ids(applyResourceFilters(all, { ...DEFAULT_FILTERS, q: s }, names));
    assert.deepEqual(q("complete SYLLABUS"), [semSyllabus.id]);
    assert.deepEqual(q("data structures"), ids([dsPyq, dsIqMod]));
    assert.deepEqual(q("trees"), [dsIqMod.id]);
    assert.deepEqual(q("module 3"), [dsIqMod.id]);
    assert.deepEqual(q("2024"), [dsPyq.id]);
    assert.deepEqual(q("december"), [dsPyq.id]);
    assert.deepEqual(q("rao"), [osPyq.id]);
    assert.deepEqual(q("nothing-like-this"), []);
    assert.ok(!searchText(dsPyq, names).includes("admin"));
  });
  it("13. Combined filters: PYQ + Data Structures + '2024'", () => {
    const r = applyResourceFilters(all, { type: "pyq", subjectId: S1, moduleId: null, q: "2024" }, names);
    assert.deepEqual(ids(r), [dsPyq.id]);
    const none = applyResourceFilters(all, { type: "pyq", subjectId: S1, moduleId: null, q: "2019" }, names);
    assert.deepEqual(none, []);
  });
  it("14. Clear filters = defaults; active detection", () => {
    assert.equal(hasActiveResourceFilters(DEFAULT_FILTERS), false);
    assert.equal(hasActiveResourceFilters({ ...DEFAULT_FILTERS, q: "x" }), true);
    assert.equal(hasActiveResourceFilters({ ...DEFAULT_FILTERS, type: "pyq" }), true);
    assert.equal(resourceFiltersToQuery(DEFAULT_FILTERS), "");
    assert.equal(resourceFiltersToQuery({ type: "pyq", subjectId: S1, moduleId: M1, q: "a b" }), `?type=pyq&subject=${S1}&module=${M1}&q=a+b`);
  });
  it("20. URL params: invalid/foreign ids and unknown types fall back safely", () => {
    assert.deepEqual(parseResourceFilters({}, subjects), DEFAULT_FILTERS);
    assert.deepEqual(parseResourceFilters({ type: "admin_notes", subject: "1 or 1=1", module: "x" }, subjects), DEFAULT_FILTERS);
    assert.deepEqual(parseResourceFilters({ subject: FOREIGN }, subjects), DEFAULT_FILTERS);
    // module of another subject is dropped
    assert.deepEqual(parseResourceFilters({ subject: S1, module: M2 }, subjects), { ...DEFAULT_FILTERS, subjectId: S1 });
    assert.deepEqual(parseResourceFilters({ type: "pyq", subject: S1, module: M1, q: "  x " }, subjects), { type: "pyq", subjectId: S1, moduleId: M1, q: "x" });
    // array params (repeated keys) use the first value; long q is capped
    assert.equal(parseResourceFilters({ q: ["abc", "zzz"] }, subjects).q, "abc");
    assert.equal(parseResourceFilters({ q: "x".repeat(500) }, subjects).q.length, 100);
    // no subjects loaded → subject/module params are ignored entirely
    assert.deepEqual(parseResourceFilters({ subject: S1, module: M1 }, []), DEFAULT_FILTERS);
  });
  it("counts are derived from loaded data only", () => {
    assert.deepEqual(countByType(all), { all: 4, syllabus: 1, pyq: 2, important_questions: 1 });
    assert.deepEqual(countByType([]), { all: 0, syllabus: 0, pyq: 0, important_questions: 0 });
  });
  it("every database document type has a presentation entry", () => {
    assert.equal(RESOURCE_CATEGORIES.length, 3);
    assert.equal(categoryFor("pyq").badge, "Previous Year Paper");
    assert.equal(categoryFor("important_questions").label, "Important Questions");
  });
  it("download file names come from student-safe metadata and are header-safe", () => {
    assert.equal(downloadFilename({ title: "DS PYQ: Dec/2024 \"final\"", mime_type: "application/pdf" }), "DS PYQ Dec2024 final.pdf");
    assert.equal(downloadFilename({ title: "   ", mime_type: "image/png" }), "document.png");
    assert.equal(safeFilename('a"b\\c/d:e*f?g<h>i|j\nk.pdf'), "abcdefghijk.pdf");
    assert.equal(safeFilename("ಕನ್ನಡ"), "document");
  });
});
