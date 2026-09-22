import "server-only";

import { cache } from "react";

import { listAdminPyqAnalytics, listStudentPyqAnalytics, type StudentPyqFilters } from "@/lib/data/pyqs";
import type { DbClient } from "@/lib/data/types";

import { buildPyqCoverageInsight, type PyqCoverageInsight } from "./analytics";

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
