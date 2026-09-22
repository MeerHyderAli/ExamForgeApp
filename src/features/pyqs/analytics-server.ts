import "server-only";

import { cache } from "react";

import { listAdminPyqAnalytics, listStudentPyqAnalytics, listStudentPyqQuestionAnalytics, type StudentPyqFilters } from "@/lib/data/pyqs";
import type { DbClient } from "@/lib/data/types";

import { buildPyqCoverageInsight, type PyqCoverageInsight } from "./analytics";

export interface PyqQuestionInsight {
  verifiedQuestionCount: number;
  distinctNormalizedQuestionCount: number;
  repeatedNormalizedQuestionCount: number;
  repeatedQuestions: { sourceTextHash: string; textPreview: string; occurrenceCount: number }[];
}

function count(rows: { facet: string; value: string; count: number }[], value: string): number {
  return rows.find((row) => row.facet === "summary" && row.value === value)?.count ?? 0;
}

export const loadStudentPyqQuestionInsight = cache(async (
  db: DbClient,
  filters: Pick<StudentPyqFilters, "branchId" | "schemeId" | "semesterId" | "subjectId">
): Promise<PyqQuestionInsight> => {
  const rows = await listStudentPyqQuestionAnalytics(db, filters);
  return {
    verifiedQuestionCount: count(rows, "questions"),
    distinctNormalizedQuestionCount: count(rows, "distinct_normalized"),
    repeatedNormalizedQuestionCount: count(rows, "repeated_normalized"),
    repeatedQuestions: rows
      .filter((row) => row.facet === "repeated_question")
      .slice(0, 5)
      .map((row) => ({ sourceTextHash: row.value, textPreview: row.label, occurrenceCount: row.count })),
  };
});

export const loadStudentPyqCoverageInsight = cache(async (
  db: DbClient,
  filters: Pick<StudentPyqFilters, "branchId" | "schemeId" | "semesterId" | "subjectId">
): Promise<PyqCoverageInsight> => {
  const rows = await listStudentPyqAnalytics(db, filters);
  return buildPyqCoverageInsight(rows);
});

export const loadAdminPyqCoverageInsight = cache(async (db: DbClient): Promise<PyqCoverageInsight> => {
  const rows = await listAdminPyqAnalytics(db);
  return buildPyqCoverageInsight(rows);
});
