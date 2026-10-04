/** Phase 33 — PYQ admin/student component smoke tests. */
import assert from "node:assert/strict";
import test from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { PyqAdminManager } from "@/components/admin/pyqs/pyq-admin-manager";
import { PyqLibrary } from "@/components/pyqs/pyq-library";
import { buildPyqCoverageInsight } from "@/features/pyqs/analytics";
import type { PyqLibraryState } from "@/features/pyqs/core";
import type { Branch, Scheme, Semester, Subject } from "@/types";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const branch: Branch = { id: U(1), code: "CSE", name: "Computer Science", is_active: true, created_at: "2026-01-01T00:00:00Z" };
const scheme: Scheme = { id: U(2), name: "2022 Scheme", year: 2022, is_active: true, created_at: "2026-01-01T00:00:00Z" };
const semester: Semester = { id: U(3), number: 5, scheme_id: scheme.id, branch_id: branch.id, is_active: true, created_at: "2026-01-01T00:00:00Z" };
const subject: Subject = { id: U(4), name: "Computer Networks", code: "BCS501", scheme_id: scheme.id, branch_id: branch.id, semester_id: semester.id, is_active: true, credits: 4, created_at: "2026-01-01T00:00:00Z" };
const studentFile = { id: U(11), collection_id: U(10), branch_id: branch.id, branch_code: branch.code, branch_name: branch.name, exam_year: 2025, exam_session: "jun", collection_title: "CSE June 2025", original_filename: "BCS501.pdf", title: null, mime_type: "application/pdf", file_size: 2048, scheme_id: scheme.id, scheme_name: scheme.name, semester_id: semester.id, semester_number: 5, subject_id: subject.id, subject_name: subject.name, subject_code: subject.code, source_name: null, description: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

test("student PYQ library renders server-side filters, collection cards and file actions", () => {
  const state: PyqLibraryState = {
    ok: true,
    filters: { branchId: branch.id, examYear: 2025, examSession: "jun", schemeId: scheme.id, semesterId: semester.id, subjectId: subject.id, subjectCode: "BCS501", collectionId: null, page: 1, selectedPaperId: null },
    branches: [branch],
    collections: [{ id: U(10), branch_id: branch.id, branch_code: branch.code, branch_name: branch.name, exam_year: 2025, exam_session: "jun", title: "CSE June 2025", description: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", file_count: 1 }],
    collectionTotal: 1,
    files: [studentFile],
    fileTotal: 1,
    counts: {
      branches: [{ value: branch.id, label: branch.code, count: 1 }],
      years: [{ value: "2025", label: "2025", count: 1 }],
      sessions: [{ value: "jun", label: "June", count: 1 }],
      schemes: [{ value: scheme.id, label: scheme.name, count: 1 }],
      semesters: [{ value: semester.id, label: "Semester 5", count: 1 }],
      subjects: [{ value: subject.id, label: subject.name, count: 1 }],
    },
    schemeOptions: [{ id: scheme.id, name: scheme.name, year: scheme.year }],
    semesterOptions: [{ id: semester.id, number: semester.number, scheme_id: scheme.id, scheme_name: scheme.name }],
    subjectOptions: [{ id: subject.id, name: subject.name, code: subject.code, semester_id: semester.id }],
    selectedFile: null,
    relatedFiles: [],
    emptyState: null,
  };
  const h = renderToStaticMarkup(<PyqLibrary state={state} />);
  const t = text(h);
  assert.match(t, /Find question papers/);
  assert.match(t, /CSE June 2025/);
  assert.match(t, /Computer Networks/);
  assert.match(t, /Selected branch/);
  assert.match(t, /Years/);
  assert.match(t, /Details & related/);
  assert.match(t, /Preview/);
  assert.match(t, /Download/);
  assert.match(h, /aria-label="Preview question paper: BCS501"/);
  assert.match(h, /aria-label="Download question paper: BCS501"/);
});

test("student PYQ library renders selected-paper context and related navigation", () => {
  const related = { ...studentFile, id: U(12), exam_year: 2024, original_filename: "BCS501-2024.pdf" };
  const state: PyqLibraryState = {
    ok: true,
    filters: { branchId: branch.id, examYear: 2025, examSession: "jun", schemeId: scheme.id, semesterId: semester.id, subjectId: subject.id, subjectCode: null, collectionId: null, page: 1, selectedPaperId: studentFile.id },
    branches: [branch],
    collections: [],
    collectionTotal: 0,
    files: [studentFile],
    fileTotal: 1,
    counts: { branches: [], years: [], sessions: [], schemes: [], semesters: [], subjects: [] },
    schemeOptions: [{ id: scheme.id, name: scheme.name, year: scheme.year }],
    semesterOptions: [{ id: semester.id, number: semester.number, scheme_id: scheme.id, scheme_name: scheme.name }],
    subjectOptions: [{ id: subject.id, name: subject.name, code: subject.code, semester_id: semester.id }],
    selectedFile: studentFile,
    relatedFiles: [related],
    emptyState: null,
  };
  const t = text(renderToStaticMarkup(<PyqLibrary state={state} />));
  assert.match(t, /Selected question paper/);
  assert.match(t, /Related papers/);
  assert.match(t, /2024/);
});

test("student PYQ pagination uses real disabled controls instead of disabled links", () => {
  const state: PyqLibraryState = {
    ok: true,
    filters: { branchId: branch.id, examYear: null, examSession: null, schemeId: null, semesterId: null, subjectId: null, subjectCode: null, collectionId: null, page: 1, selectedPaperId: null },
    branches: [branch],
    collections: [],
    collectionTotal: 0,
    files: [studentFile],
    fileTotal: 25,
    counts: { branches: [], years: [], sessions: [], schemes: [], semesters: [], subjects: [] },
    schemeOptions: [],
    semesterOptions: [],
    subjectOptions: [],
    selectedFile: null,
    relatedFiles: [],
    emptyState: null,
  };
  const h = renderToStaticMarkup(<PyqLibrary state={state} />);
  assert.match(h, /aria-label="PYQ pagination"/);
  assert.match(h, /<button[^>]*disabled=""[^>]*aria-disabled="true"[^>]*>Previous<\/button>/);
  assert.match(h, /href="\/pyqs\?branch=00000000-0000-4000-8000-000000000001&amp;page=2"[^>]*>Next<\/a>/);
});


test("admin PYQ manager renders create, ZIP, multi-PDF and classification controls", () => {
  const h = renderToStaticMarkup(
    <PyqAdminManager
      branches={[branch]}
      schemes={[scheme]}
      semesters={[semester]}
      subjects={[subject]}
      collections={[{ id: U(10), branch_id: branch.id, exam_year: 2025, exam_session: "jun", title: "CSE June 2025", description: null, publication_status: "draft", file_count: 1, published_file_count: 0, branch }]}
      selectedCollection={{ id: U(10), branch_id: branch.id, exam_year: 2025, exam_session: "jun", title: "CSE June 2025", description: null, publication_status: "draft", file_count: 1, published_file_count: 0, branch }}
      files={[{ id: U(11), original_filename: "BCS501.pdf", title: null, file_size: 2048, publication_status: "draft", scheme_id: null, semester_id: null, subject_id: null, subject_code: "BCS501", source_name: null, description: null }]}
      analytics={buildPyqCoverageInsight([
        { facet: "summary", value: "total_published", label: "Published papers", count: 1 },
        { facet: "summary", value: "classified", label: "Classified", count: 1 },
        { facet: "summary", value: "unclassified", label: "Unclassified", count: 0 },
        { facet: "branch", value: branch.id, label: "CSE — Computer Science", count: 1 },
        { facet: "year", value: "2025", label: "2025", count: 1 },
        { facet: "session", value: "jun", label: "jun", count: 1 },
        { facet: "semester", value: semester.id, label: "Semester 5", count: 1 },
        { facet: "subject", value: subject.id, label: "BCS501 — Computer Networks", count: 1 },
      ])}
    />
  );
  const t = text(h);
  assert.match(t, /Create collection/);
  assert.match(t, /ZIP upload/);
  assert.match(t, /Multiple PDF upload/);
  assert.match(t, /Import valid files/);
  assert.match(t, /Published PYQ coverage analytics/);
  assert.match(t, /Branch coverage/);
  assert.match(t, /Quality overview/);
  assert.match(t, /Unclassified files here/);
  assert.match(t, /Unclassified/);
  assert.match(t, /Scheme/);
  assert.match(t, /Semester/);
  assert.match(t, /Subject/);
});
