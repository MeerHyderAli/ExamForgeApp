import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  calculateAcademicSummary,
  calculateCgpa,
  calculateCgpaFromSemesterGpas,
  calculateSgpa,
  convertCgpaToPercentage,
  planCgpaTarget,
  planCgpaTargetFromCurrentCgpa,
} from "../core";
import { getAcademicSchemeRule, VTU_BE_BTECH_2022_RULE } from "../schemes";

const SCHEME = { id: "00000000-0000-4000-8000-000000000001", name: "2022 Scheme", year: 2022 };
const OTHER_SCHEME = { id: "00000000-0000-4000-8000-000000000002", name: "2021 Scheme", year: 2021 };
const course = (grade: string, credits = 3, courseName = "Course") => ({ grade, credits, courseName });

describe("VTU academic calculation registry", () => {
  it("only permits the explicitly registered B.E./B.Tech. 2022 database scheme", () => {
    assert.equal(getAcademicSchemeRule(SCHEME), VTU_BE_BTECH_2022_RULE);
    assert.equal(getAcademicSchemeRule(OTHER_SCHEME), null);
    assert.equal(getAcademicSchemeRule({ ...SCHEME, name: "Some other 2022 programme" }), null);
  });

  it("maps every 22OB 6.1 grade point and keeps F credits in SGPA", () => {
    const result = calculateSgpa(SCHEME, [
      course("O", 3),
      course("A+", 3),
      course("A", 3),
      course("B+", 3),
      course("B", 3),
      course("C", 3),
      course("P", 3),
      course("F", 3),
    ]);
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.equal(result.value.qualityPoints, 147);
    assert.equal(result.value.includedCredits, 24);
    assert.equal(result.value.gpa, 6.13);
    assert.equal(result.value.hasFailedCourses, true);
  });

  it("excludes audit and non-credit grades, and enforces their credit shapes", () => {
    const result = calculateSgpa(SCHEME, [course("A", 4), course("AU", 2), course("PP", 0), course("NP", 0), course("W", 0)]);
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.equal(result.value.gpa, 8);
    assert.equal(result.value.includedCredits, 4);
    assert.equal(result.value.excludedSubjects, 4);

    const malformed = calculateSgpa(SCHEME, [course("PP", 1)]);
    assert.deepEqual(malformed, { ok: false, code: "INVALID_SUBJECT", message: "Each course needs a supported grade and a valid credit value." });
  });

  it("does not invent an SGPA for DX, AB, or IC; DX is explicitly excluded from CGPA", () => {
    for (const grade of ["DX", "AB", "IC"]) {
      const sgpa = calculateSgpa(SCHEME, [course("A", 3), course(grade, grade === "IC" ? 0 : 3)]);
      assert.equal(sgpa.ok, false, grade);
      if (!sgpa.ok) assert.equal(sgpa.code, "GRADE_NEEDS_RESOLUTION");
    }

    const cgpa = calculateCgpa(SCHEME, [course("A", 3), course("DX", 3)]);
    assert.ok(cgpa.ok);
    if (cgpa.ok) {
      assert.equal(cgpa.value.gpa, 8);
      assert.equal(cgpa.value.includedCredits, 3);
      assert.equal(cgpa.value.excludedSubjects, 1);
    }
  });

  it("rejects unsupported schemes and malformed grades/credits deterministically", () => {
    const unsupported = calculateSgpa(OTHER_SCHEME, [course("A")]);
    assert.equal(unsupported.ok, false);
    if (!unsupported.ok) assert.equal(unsupported.code, "UNSUPPORTED_SCHEME");

    for (const subject of [course("E"), course("a"), course("A", 1.5), course("A", -1), { grade: "A", credits: 3, courseName: "" }]) {
      const result = calculateSgpa(SCHEME, [subject]);
      assert.equal(result.ok, false, JSON.stringify(subject));
      if (!result.ok) assert.equal(result.code, "INVALID_SUBJECT");
    }
  });

  it("builds an exact credit-weighted CGPA instead of averaging rounded semester SGPAs", () => {
    const summary = calculateAcademicSummary(SCHEME, [
      { semesterNumber: 1, subjects: [course("O", 1), course("P", 1)] }, // 7.00
      { semesterNumber: 2, subjects: [course("O", 8)] }, // 10.00
    ]);
    assert.ok(summary.ok);
    if (!summary.ok) return;
    assert.ok(summary.value.cumulative.ok);
    if (!summary.value.cumulative.ok) return;
    // (10 + 4 + 80) / (1 + 1 + 8) = 9.40; unweighted would be 8.50.
    assert.equal(summary.value.cumulative.value.gpa, 9.4);
    assert.equal(summary.value.cumulative.value.qualityPoints, 94);
    assert.equal(summary.value.cumulative.value.includedCredits, 10);
    assert.deepEqual(summary.value.semesterResults.map((s) => s.semesterNumber), [1, 2]);
  });

  it("calculates standalone CGPA from credit-weighted semester SGPAs", () => {
    const result = calculateCgpaFromSemesterGpas(SCHEME, [{ sgpa: 7, credits: 2 }, { sgpa: 9, credits: 8 }]);
    assert.ok(result.ok);
    if (result.ok) assert.equal(result.value.gpa, 8.6);

    const bad = calculateCgpaFromSemesterGpas(SCHEME, [{ sgpa: 11, credits: 20 }]);
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.code, "INVALID_SEMESTER_GPA");
  });

  it("rejects duplicate/out-of-range semester summaries", () => {
    const duplicate = calculateAcademicSummary(SCHEME, [
      { semesterNumber: 1, subjects: [course("A")] },
      { semesterNumber: 1, subjects: [course("A")] },
    ]);
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.equal(duplicate.code, "DUPLICATE_SEMESTER");

    const outOfRange = calculateAcademicSummary(SCHEME, [{ semesterNumber: 9, subjects: [course("A")] }]);
    assert.equal(outOfRange.ok, false);
    if (!outOfRange.ok) assert.equal(outOfRange.code, "INVALID_SEMESTER");
  });

  it("uses the documented 2022 CGPA percentage conversion only for the registered scheme", () => {
    assert.deepEqual(convertCgpaToPercentage(SCHEME, 8.2), { ok: true, value: 82 });
    const invalid = convertCgpaToPercentage(SCHEME, 10.1);
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.code, "INVALID_CGPA");
    const unsupported = convertCgpaToPercentage(OTHER_SCHEME, 8.2);
    assert.equal(unsupported.ok, false);
    if (!unsupported.ok) assert.equal(unsupported.code, "UNSUPPORTED_SCHEME");
  });

  it("plans a target from exact quality points and makes unreachable targets explicit", () => {
    const target = planCgpaTarget(SCHEME, { currentQualityPoints: 120, completedCredits: 16, plannedCredits: 8, targetCgpa: 8.25 });
    assert.deepEqual(target, {
      ok: true,
      value: { targetCgpa: 8.25, currentCgpa: 7.5, completedCredits: 16, plannedCredits: 8, requiredAverage: 9.75, bestPossibleCgpa: 8.33, alreadyAtTarget: false },
    });

    const unreachable = planCgpaTarget(SCHEME, { currentQualityPoints: 120, completedCredits: 16, plannedCredits: 8, targetCgpa: 9 });
    assert.equal(unreachable.ok, false);
    if (!unreachable.ok) assert.equal(unreachable.code, "UNREACHABLE_TARGET");

    const standalone = planCgpaTargetFromCurrentCgpa(SCHEME, { currentCgpa: 8, completedCredits: 20, plannedCredits: 20, targetCgpa: 8.5 });
    assert.ok(standalone.ok);
    if (standalone.ok) assert.equal(standalone.value.requiredAverage, 9);

    const noCredits = planCgpaTargetFromCurrentCgpa(SCHEME, { currentCgpa: 8, completedCredits: 0, plannedCredits: 20, targetCgpa: 8.5 });
    assert.equal(noCredits.ok, false);
    if (!noCredits.ok) assert.equal(noCredits.code, "INVALID_TARGET_INPUT");
  });
});
