/** Phase 34 — PYQ discovery URL, empty-state and contextual-link tests. */
import assert from "node:assert/strict";
import test from "node:test";

import { buildPyqEmptyState, loadPyqLibrary, pyqDownloadFilename, pyqHref, resolveContextualPyqHref, type PyqLibraryState } from "@/features/pyqs/core";
import { studentPyqQuerySchema } from "@/features/pyqs/schemas";
import type { DbClient } from "@/lib/data/types";
import type { PyqFilterCount } from "@/types";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const branchId = U(1);
const schemeId = U(2);
const semesterId = U(3);
const subjectId = U(4);
const paperId = U(5);

function empty(filters: Partial<PyqLibraryState["filters"]>) {
  return buildPyqEmptyState({
    fileTotal: 0,
    filters: {
      branchId,
      examYear: null,
      examSession: null,
      schemeId: null,
      semesterId: null,
      subjectId: null,
      subjectCode: null,
      collectionId: null,
      selectedPaperId: null,
      page: 1,
      ...filters,
    },
  });
}

function dbWithCounts(rows: PyqFilterCount[]) {
  const calls: unknown[] = [];
  const db = {
    rpc(name: string, args: unknown) {
      calls.push({ name, args });
      return Promise.resolve({ data: rows, error: null });
    },
  } as unknown as DbClient;
  return { db, calls };
}

function dbForCatalog(rows: Record<string, Record<string, unknown>[]>) {
  return {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const q = {
        select() { return q; },
        order() { return q; },
        eq(key: string, value: unknown) { filters[key] = value; return q; },
        maybeSingle() {
          const row = (rows[table] ?? []).find((item) => Object.entries(filters).every(([key, value]) => item[key] === value));
          return Promise.resolve({ data: row ?? null, error: null });
        },
        then(resolve: (value: { data: Record<string, unknown>[]; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: rows[table] ?? [], error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  } as unknown as DbClient;
}

test("student PYQ query parsing accepts stable params and month aliases", () => {
  const parsed = studentPyqQuerySchema.parse({
    branch: branchId,
    year: "2025",
    session: "January",
    scheme: schemeId,
    semester: semesterId,
    subject: subjectId,
    paper: paperId,
    page: "2",
  });
  assert.equal(parsed.session, "jan");
  assert.equal(parsed.year, 2025);
  assert.equal(parsed.page, 2);
  assert.equal(parsed.scheme, schemeId);
  assert.equal(parsed.paper, paperId);
});

test("student PYQ query parsing rejects invalid UUIDs, years and sessions", () => {
  assert.equal(studentPyqQuerySchema.safeParse({ branch: "not-a-uuid" }).success, false);
  assert.equal(studentPyqQuerySchema.safeParse({ year: "1999" }).success, false);
  assert.equal(studentPyqQuerySchema.safeParse({ session: "winter" }).success, false);
  assert.equal(studentPyqQuerySchema.safeParse({ paper: "also-bad" }).success, false);
});

test("student PYQ loader fails safe for invalid academic URL combinations", async () => {
  const result = await loadPyqLibrary(
    { db: dbForCatalog({
      branches: [{ id: branchId, code: "CSE", name: "Computer Science", is_active: true }],
      schemes: [{ id: schemeId, is_active: true }],
      semesters: [{ id: semesterId, branch_id: U(99), scheme_id: schemeId, is_active: true }],
      subjects: [{ id: subjectId, branch_id: branchId, scheme_id: schemeId, semester_id: semesterId, is_active: true }],
    }), storage: null },
    { branch: branchId, scheme: schemeId, semester: semesterId, subject: subjectId },
    { defaultBranchId: null }
  );
  assert.equal(result.ok, false);
  assert.match(result.message, /invalid/i);
});

test("pyqHref emits stable shareable query params and omits page one", () => {
  assert.equal(
    pyqHref({ branchId, examYear: 2025, examSession: "jan", schemeId, semesterId, subjectId, subjectCode: "BCS501", selectedPaperId: paperId, page: 1 }),
    `/pyqs?branch=${branchId}&year=2025&session=jan&scheme=${schemeId}&semester=${semesterId}&subject=${subjectId}&code=BCS501&paper=${paperId}`
  );
  assert.equal(pyqHref({ branchId, page: 3 }), `/pyqs?branch=${branchId}&page=3`);
  assert.equal(pyqHref(), "/pyqs");
});

test("PYQ empty states explain no library, year, session and academic-filter matches truthfully", () => {
  assert.match(empty({})?.title ?? "", /No PYQs available/);
  assert.match(empty({ examYear: 2025 })?.title ?? "", /exam year/);
  assert.match(empty({ examYear: 2025, examSession: "jun" })?.title ?? "", /exam session/);
  const academic = empty({ examYear: 2025, examSession: "jun", semesterId, subjectId });
  assert.match(academic?.title ?? "", /academic filters/);
  assert.match(academic?.description ?? "", /unclassified PYQs/);
});

test("contextual PYQ links preserve subject/semester only when published counts exist", async () => {
  const rows: PyqFilterCount[] = [
    { facet: "branch", value: branchId, label: "CSE", count: 3 },
    { facet: "semester", value: semesterId, label: "Semester 5", count: 2 },
    { facet: "subject", value: subjectId, label: "BCS501", count: 1 },
  ];
  const { db, calls } = dbWithCounts(rows);
  assert.equal(await resolveContextualPyqHref(db, { branchId, semesterId, subjectId }), `/pyqs?branch=${branchId}&semester=${semesterId}&subject=${subjectId}`);
  assert.equal(calls.length, 1, "contextual link should use one counts RPC");

  const semOnly = dbWithCounts(rows.filter((row) => row.facet !== "subject"));
  assert.equal(await resolveContextualPyqHref(semOnly.db, { branchId, semesterId, subjectId }), `/pyqs?branch=${branchId}&semester=${semesterId}`);

  const branchOnly = dbWithCounts([{ facet: "branch", value: branchId, label: "CSE", count: 1 }]);
  assert.equal(await resolveContextualPyqHref(branchOnly.db, { branchId, semesterId, subjectId }), `/pyqs?branch=${branchId}`);

  const none = dbWithCounts([]);
  assert.equal(await resolveContextualPyqHref(none.db, { branchId, semesterId, subjectId }), "/pyqs");
});

test("download filenames are sanitized and remain PDFs", () => {
  assert.equal(pyqDownloadFilename({ title: "  CN: Module/1?  ", subject_code: null, original_filename: "raw.pdf" }), "CN Module1.pdf");
  assert.equal(pyqDownloadFilename({ title: null, subject_code: "BCS501", original_filename: "raw.pdf" }), "BCS501.pdf");
  assert.equal(pyqDownloadFilename({ title: null, subject_code: null, original_filename: "question.PDF" }), "question.pdf");
});
