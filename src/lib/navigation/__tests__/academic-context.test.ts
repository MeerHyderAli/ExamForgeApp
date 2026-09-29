/** Phase 17 — shared academic navigation context: parse / resolve / build (pure). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  academicContextFromParams,
  answersHref,
  buildAcademicHref,
  examHref,
  examPrepHref,
  importantQuestionsHref,
  parseAcademicContext,
  quizHref,
  resolveAcademicContext,
  searchHref,
  studentCornerHref,
  studyPlanHref,
  subjectHubHref,
} from "../academic-context";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DS = U(1), OS = U(2), DS_M1 = U(11), DS_M3 = U(13), OS_M1 = U(21), FOREIGN = U(99);
const TREE = [
  { id: DS, modules: [{ id: DS_M1 }, { id: DS_M3 }] },
  { id: OS, modules: [{ id: OS_M1 }] },
];

describe("Academic navigation context (Phase 17)", () => {
  describe("parse", () => {
    it("valid uuid, lower-cased; arrays collapse to the first value", () => {
      assert.deepEqual(parseAcademicContext({ subject: DS.toUpperCase(), module: [DS_M1, OS_M1] }), { subjectId: DS, moduleId: DS_M1 });
    });
    it("malformed values → null; module without subject is dropped", () => {
      assert.deepEqual(parseAcademicContext({ subject: "abc", module: DS_M1 }), { subjectId: null, moduleId: null });
      assert.deepEqual(parseAcademicContext({ module: DS_M1 }), { subjectId: null, moduleId: null });
      assert.deepEqual(parseAcademicContext({ subject: DS, module: "undefined" }), { subjectId: DS, moduleId: null });
      assert.deepEqual(parseAcademicContext({ subject: "", module: "" }), { subjectId: null, moduleId: null });
      assert.deepEqual(parseAcademicContext({}), { subjectId: null, moduleId: null });
    });
  });

  describe("resolve (against an already-authorised tree)", () => {
    it("subject only; subject + module", () => {
      assert.deepEqual(resolveAcademicContext({ subjectId: DS, moduleId: null }, TREE).context, { subjectId: DS, moduleId: null });
      const r = resolveAcademicContext({ subjectId: DS, moduleId: DS_M3 }, TREE);
      assert.deepEqual(r.context, { subjectId: DS, moduleId: DS_M3 });
      assert.equal(r.subject?.id, DS);
      assert.equal(r.module?.id, DS_M3);
    });
    it("cross-subject module → subject kept, module dropped", () => {
      const r = resolveAcademicContext({ subjectId: DS, moduleId: OS_M1 }, TREE);
      assert.deepEqual(r.context, { subjectId: DS, moduleId: null });
      assert.equal(r.module, null);
    });
    it("unauthorised / forged subject → nothing, even with a real module", () => {
      assert.deepEqual(resolveAcademicContext({ subjectId: FOREIGN, moduleId: DS_M1 }, TREE).context, { subjectId: null, moduleId: null });
      assert.deepEqual(academicContextFromParams({ subject: FOREIGN, module: DS_M1 }, TREE).context, { subjectId: null, moduleId: null });
    });
    it("unauthorised module under an authorised subject → module dropped", () => {
      assert.deepEqual(academicContextFromParams({ subject: DS, module: FOREIGN }, TREE).context, { subjectId: DS, moduleId: null });
    });
    it("empty tree (e.g. tree load failed) → nothing", () => {
      assert.deepEqual(academicContextFromParams({ subject: DS, module: DS_M1 }, []).context, { subjectId: null, moduleId: null });
    });
  });

  describe("build (hygiene)", () => {
    it("only supported params; module never without subject; no undefined/null/empty", () => {
      assert.equal(buildAcademicHref("/x", { subjectId: DS, moduleId: DS_M1 }), `/x?subject=${DS}&module=${DS_M1}`);
      assert.equal(buildAcademicHref("/x", { subjectId: null, moduleId: DS_M1 }), "/x");
      assert.equal(buildAcademicHref("/x", { subjectId: undefined, moduleId: undefined }), "/x");
      assert.equal(buildAcademicHref("/x", null), "/x");
      assert.equal(buildAcademicHref("/x", { subjectId: "", moduleId: "" }), "/x");
      assert.equal(buildAcademicHref("/x", { subjectId: DS }, { mode: undefined, saved: false, foo: null }), `/x?subject=${DS}`);
      for (const h of [quizHref(null, DS_M1), examHref(undefined, undefined), answersHref(null, null), studyPlanHref()]) {
        assert.doesNotMatch(h, /undefined|null|=&|=$/);
      }
    });
    it("route helpers", () => {
      assert.equal(examPrepHref(DS, DS_M1), `/exam-prep?subject=${DS}&module=${DS_M1}`);
      assert.equal(quizHref(DS, DS_M1), `/quiz?subject=${DS}&module=${DS_M1}`);
      assert.equal(examHref(DS, DS_M1), `/quiz?mode=exam&subject=${DS}&module=${DS_M1}`);
      assert.equal(examHref(), "/quiz?mode=exam");
      assert.equal(importantQuestionsHref(DS), `/important-questions?subject=${DS}`);
      assert.equal(answersHref(DS, DS_M1, { saved: true }), `/answers?saved=true&subject=${DS}&module=${DS_M1}`);
      assert.equal(answersHref(null, null, { saved: true }), "/answers?saved=true", "Phase 11E Saved view preserved");
      assert.equal(studentCornerHref(DS), `/student-corner?subject=${DS}`);
      assert.equal(subjectHubHref(DS, DS_M1), `/subjects/${DS}?module=${DS_M1}`);
      assert.equal(subjectHubHref(), "/student-corner");
      assert.equal(studyPlanHref(DS, DS_M1), `/study-plan?subject=${DS}&module=${DS_M1}`);
      assert.equal(studyPlanHref(), "/study-plan");
      assert.equal(searchHref(DS, DS_M1), `/search?subject=${DS}&module=${DS_M1}`);
      assert.equal(searchHref(DS, null, { type: "important-question", q: " arrays " }), `/search?q=arrays&type=important-question&subject=${DS}`);
      assert.equal(searchHref(null, DS_M1, { type: "pyq", year: 2024, session: "jan" }), "/search?type=pyq&year=2024&session=jan");
    });
  });
});
