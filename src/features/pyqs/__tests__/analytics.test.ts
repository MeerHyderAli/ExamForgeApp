/** Phase 35 — PYQ analytics are factual, paper-level and non-predictive. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildPyqCoverageInsight,
  hasQuestionLevelPyqData,
  pyqCoverageStatus,
  pyqCoverageStatusDescription,
  pyqCoverageStatusLabel,
  PYQ_COVERAGE_THRESHOLDS,
} from "@/features/pyqs/analytics";
import type { PyqAnalyticsRow } from "@/types";

const rows: PyqAnalyticsRow[] = [
  { facet: "summary", value: "total", label: "Published papers", count: 6 },
  { facet: "summary", value: "classified", label: "Classified papers", count: 4 },
  { facet: "summary", value: "unclassified", label: "Unclassified papers", count: 2 },
  { facet: "branch", value: "branch-1", label: "CSE — Computer Science", count: 6 },
  { facet: "year", value: "2025", label: "2025", count: 4 },
  { facet: "year", value: "2024", label: "2024", count: 2 },
  { facet: "session", value: "jan", label: "jan", count: 2 },
  { facet: "session", value: "jun", label: "jun", count: 3 },
  { facet: "session", value: "dec", label: "dec", count: 1 },
  { facet: "year_session", value: "2025:jan", label: "2025 · jan", count: 2 },
  { facet: "year_session", value: "2025:jun", label: "2025 · jun", count: 2 },
  { facet: "year_session", value: "2024:dec", label: "2024 · dec", count: 1 },
  { facet: "semester", value: "semester-5", label: "Semester 5", count: 4 },
  { facet: "subject", value: "subject-cn", label: "BCS501 — Computer Networks", count: 4 },
];

test("coverage-state thresholds are centralized and factual", () => {
  assert.deepEqual(PYQ_COVERAGE_THRESHOLDS, {
    limited: { min: 1, max: 2 },
    partial: { min: 3, max: 5 },
    good: { min: 6 },
  });
  assert.equal(pyqCoverageStatus(0), "NO_DATA");
  assert.equal(pyqCoverageStatus(1), "LIMITED");
  assert.equal(pyqCoverageStatus(2), "LIMITED");
  assert.equal(pyqCoverageStatus(3), "PARTIAL");
  assert.equal(pyqCoverageStatus(5), "PARTIAL");
  assert.equal(pyqCoverageStatus(6), "GOOD");
  assert.equal(pyqCoverageStatusLabel("GOOD"), "Good");
  assert.match(pyqCoverageStatusDescription("GOOD"), /stored/);
  assert.doesNotMatch(pyqCoverageStatusDescription("GOOD"), /likely|guarantee|predict/i);
});

test("analytics builder returns paper counts, year/session distributions and classification counts", () => {
  const insight = buildPyqCoverageInsight(rows);
  assert.equal(insight.totalPublishedPapers, 6);
  assert.equal(insight.classifiedPapers, 4);
  assert.equal(insight.unclassifiedPapers, 2);
  assert.equal(insight.coverageStatus, "GOOD");
  assert.equal(insight.oldestYear, 2024);
  assert.equal(insight.latestYear, 2025);
  assert.equal(insight.yearRangeLabel, "2024–2025");
  assert.deepEqual(insight.years.map((item) => item.value), ["2025", "2024"]);
  assert.equal(insight.sessions.find((item) => item.value === "jun")?.label, "June");
  assert.equal(insight.yearSessions.find((item) => item.value === "2025:jan")?.sessionLabel, "January");
  assert.equal(insight.subjects[0]?.label, "BCS501 — Computer Networks");
});

test("empty dataset remains a truthful no-data state", () => {
  const insight = buildPyqCoverageInsight([
    { facet: "summary", value: "total", label: "Published papers", count: 0 },
    { facet: "summary", value: "classified", label: "Classified papers", count: 0 },
    { facet: "summary", value: "unclassified", label: "Unclassified papers", count: 0 },
  ]);
  assert.equal(insight.totalPublishedPapers, 0);
  assert.equal(insight.coverageStatus, "NO_DATA");
  assert.equal(insight.yearRangeLabel, "No years available");
  assert.deepEqual(insight.sessions, []);
});

test("module, topic and repeated-question analysis are not falsely generated without stored metadata", () => {
  const insight = buildPyqCoverageInsight(rows);
  assert.equal(insight.moduleCoverageSupported, false);
  assert.match(insight.moduleCoverageMessage, /do not contain module-level classification/);
  assert.equal(insight.repeatedQuestionAnalysisSupported, false);
  assert.match(insight.repeatedQuestionAnalysisMessage, /extracted question text/);
  assert.equal(insight.topicAnalysisSupported, false);
  assert.match(insight.topicAnalysisMessage, /does not infer topics/);
  assert.equal(hasQuestionLevelPyqData(), false);
});

test("Exam Prep and Study Plan integrate PYQ context without changing performance/readiness formulas", () => {
  const examPrepPage = readFileSync("src/app/(protected)/(app)/exam-prep/page.tsx", "utf8");
  const studyPlanPage = readFileSync("src/app/(protected)/(app)/study-plan/page.tsx", "utf8");
  assert.match(examPrepPage, /PyqCoverageCard/);
  assert.match(examPrepPage, /not predictions/);
  assert.match(studyPlanPage, /PYQ context for this study plan/);
  assert.match(studyPlanPage, /Study-plan priorities are unchanged/);

  const performanceCore = readFileSync("src/features/performance/core.ts", "utf8");
  const readinessCore = readFileSync("src/features/readiness/core.ts", "utf8");
  assert.doesNotMatch(performanceCore, /pyq/i, "performance formulas must not depend on PYQs");
  assert.doesNotMatch(readinessCore, /pyq/i, "readiness formulas must not depend on PYQs");
});
