import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AcademicSearchPage } from "@/components/search/academic-search-page";
import type { AcademicSearchState } from "../types";

const S = "00000000-0000-4000-8000-000000000001";
const M = "00000000-0000-4000-8000-000000000002";

function state(overrides: Partial<AcademicSearchState> = {}): AcademicSearchState {
  const base: AcademicSearchState = {
    kind: "results",
    filters: {
      q: "data",
      normalizedQ: "data",
      type: "all",
      subjectId: null,
      moduleId: null,
      examYear: null,
      examSession: null,
      page: 1,
      pageSize: 20,
    },
    subjectOptions: [{ id: S, name: "Data Structures", code: "BCS301", order: 0, modules: [{ id: M, name: "Stacks", number: 1, subjectId: S }] }],
    moduleOptions: [],
    results: [
      {
        id: S,
        type: "subject",
        title: "BCS301 · Data Structures",
        description: "4 credits · 1 active module",
        href: `/subjects/${S}`,
        subjectId: S,
        subjectName: "Data Structures",
        subjectCode: "BCS301",
        moduleId: null,
        moduleName: null,
        moduleNumber: null,
        schemeName: "2022 Scheme",
        branchName: "Computer Science",
        semesterNumber: 3,
        examYear: null,
        examSession: null,
        createdAt: "2026-09-01T00:00:00Z",
        resourceAccess: null,
        documentType: null,
        score: 400,
        tieBreaker: "0000",
      },
      {
        id: "answer-id",
        type: "answer",
        title: "What is a data stack?",
        description: "Exam answer · 5 marks",
        href: "/answers/answer-id",
        subjectId: S,
        subjectName: "Data Structures",
        subjectCode: "BCS301",
        moduleId: M,
        moduleName: "Stacks",
        moduleNumber: 1,
        schemeName: "2022 Scheme",
        branchName: "Computer Science",
        semesterNumber: 3,
        examYear: null,
        examSession: null,
        createdAt: "2026-09-02T00:00:00Z",
        resourceAccess: null,
        documentType: null,
        score: 100,
        tieBreaker: "0000",
      },
    ],
    pageInfo: { page: 1, pageSize: 20, hasMore: false, windowCount: 2 },
    message: null,
  };
  return { ...base, ...overrides };
}

describe("Academic Search UI", () => {
  it("renders accessible search controls, status and canonical result links", () => {
    const html = renderToStaticMarkup(<AcademicSearchPage state={state()} />);
    assert.match(html, /<h1[^>]*>Search<\/h1>/);
    assert.match(html, /role="search"/);
    assert.match(html, /Search query/);
    assert.match(html, /Resource type/);
    assert.match(html, /PYQ year/);
    assert.match(html, /BCS301 · Data Structures/);
    assert.match(html, new RegExp(`href="/subjects/${S}`));
    assert.match(html, /href="\/answers\/answer-id"/);
    assert.match(html, new RegExp(`href="/subjects/${S}\\?module=${M}"`));
    assert.match(html, new RegExp(`href="/exam-prep\\?subject=${S}&amp;module=${M}"`));
    assert.match(html, /View subject/);
    assert.match(html, /Prepare for subject/);
    assert.match(html, /Showing 1–2 of 2 bounded-window matches/);
    for (const forbidden of ["storage_key", "r2://", "admin_notes", "source_text_hash", "provider_secret", "semantic search", "vector search"]) {
      assert.doesNotMatch(html.toLowerCase(), new RegExp(forbidden));
    }
  });

  it("renders validated subject/module context with safe clear actions", () => {
    const html = renderToStaticMarkup(
      <AcademicSearchPage
        state={state({
          filters: { ...state().filters, subjectId: S, moduleId: M },
          moduleOptions: [{ id: M, name: "Stacks", number: 1, subjectId: S }],
        })}
      />
    );
    assert.match(html, /Searching within validated subject context/);
    assert.match(html, /This context came from your authorised academic profile/);
    assert.match(html, /Clear module/);
    assert.match(html, /Clear subject/);
    assert.match(html, new RegExp(`href="/search\\?q=data&amp;subject=${S}"`));
    assert.match(html, /href="\/search\?q=data"/);
    assert.match(html, new RegExp(`href="/subjects/${S}\\?module=${M}"`));
  });

  it("does not offer module-only search UI before a subject is selected", () => {
    const html = renderToStaticMarkup(<AcademicSearchPage state={state({ moduleOptions: [{ id: M, name: "Stacks", number: 1, subjectId: S }] })} />);
    assert.match(html, /id="academic-search-module"[^>]*disabled=""/);
    assert.match(html, /Choose a subject for module scope/);
    assert.doesNotMatch(html, /Module 1 · Stacks/);
  });

  it("renders no-query, no-results and invalid-filter states truthfully", () => {
    const noQuery = renderToStaticMarkup(<AcademicSearchPage state={state({ kind: "no-query", results: [], pageInfo: { page: 1, pageSize: 20, hasMore: false, windowCount: 0 }, message: "Search your subjects, notes, PYQs, important questions and answers." })} />);
    assert.match(noQuery, /Start with a search/);
    assert.match(noQuery, /Search your subjects, notes, PYQs, important questions and answers\./);
    assert.match(noQuery, /Browse your subjects/);

    const noResults = renderToStaticMarkup(<AcademicSearchPage state={state({ results: [], filters: { ...state().filters, q: "arrays", normalizedQ: "arrays", type: "pyq", subjectId: S, examYear: 2024, examSession: "jan" }, pageInfo: { page: 1, pageSize: 20, hasMore: false, windowCount: 0 }, message: "No matching academic resources found." })} />);
    assert.match(noResults, /No results/);
    assert.match(noResults, /Active filters:/);
    assert.match(noResults, /query “arrays”/);
    assert.match(noResults, /Remove year\/session/);
    assert.match(noResults, /Browse PYQs/);
    assert.match(noResults, /Browse subject hub/);
    assert.match(noResults, /href="\/search\?q=arrays"/);

    const invalid = renderToStaticMarkup(<AcademicSearchPage state={state({ kind: "invalid-filter", results: [], pageInfo: { page: 1, pageSize: 20, hasMore: false, windowCount: 0 }, message: "No matching academic resources found. One or more filters do not belong to your current semester." })} />);
    assert.match(invalid, /No results for those filters/);
    assert.doesNotMatch(invalid, /SQLSTATE|row-level security|Supabase|PostgREST/);
  });
});
