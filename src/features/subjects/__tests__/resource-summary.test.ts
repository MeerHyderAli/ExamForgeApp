import "server-only";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SubjectWithModules, ProfileWithAcademics } from "@/types";

import {
  buildSubjectHubHref,
  buildSubjectHubLinks,
  loadSubjectResourceSummary,
  resolveSubjectHubContext,
  resourceCountText,
  type SummaryDeps,
} from "../resource-summary";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHEME = U(1), BRANCH = U(2), SEM = U(3), OTHER_SEM = U(4);
const DS = U(10), OS = U(20), FOREIGN = U(99);
const DS_M1 = U(11), DS_M2 = U(12), OS_M1 = U(21), INACTIVE_MODULE = U(13);

function subject(id: string, semesterId = SEM): SubjectWithModules {
  return {
    id,
    scheme_id: SCHEME,
    branch_id: BRANCH,
    semester_id: semesterId,
    name: id === DS ? "Data Structures" : "Operating Systems",
    code: id === DS ? "BCS301" : "BCS302",
    credits: 4,
    is_active: true,
    created_at: "2026-09-01T00:00:00Z",
    modules: id === DS ? [
      { id: DS_M1, subject_id: DS, name: "Arrays", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z" },
      { id: DS_M2, subject_id: DS, name: "Trees", number: 2, is_active: true, created_at: "2026-09-01T00:00:00Z" },
      { id: INACTIVE_MODULE, subject_id: DS, name: "Archived", number: 3, is_active: false, created_at: "2026-09-01T00:00:00Z" },
    ] : [
      { id: OS_M1, subject_id: OS, name: "Processes", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z" },
    ],
  };
}

const profile = {
  id: U(500),
  email: "student@example.test",
  full_name: "Student",
  role: "student",
  scheme_id: SCHEME,
  branch_id: BRANCH,
  semester_id: SEM,
  onboarding_completed: true,
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
  academic: {
    scheme: { id: SCHEME, name: "2022 Scheme", year: 2022, is_active: true, created_at: "2026-09-01T00:00:00Z" },
    branch: { id: BRANCH, name: "Computer Science", code: "CSE", is_active: true, created_at: "2026-09-01T00:00:00Z" },
    semester: { id: SEM, scheme_id: SCHEME, branch_id: BRANCH, number: 3, is_active: true, created_at: "2026-09-01T00:00:00Z" },
  },
} as ProfileWithAcademics;

const tree = [subject(DS), subject(OS), subject(FOREIGN, OTHER_SEM)];

describe("Phase 38 subject resource summary", () => {
  it("validates subject routes against the authorised academic tree", () => {
    const valid = resolveSubjectHubContext({ subjectId: DS.toUpperCase(), searchParams: {}, subjects: tree, profile });
    assert.equal(valid.ok, true);
    assert.equal(valid.ok && valid.value.subject.id, DS);
    assert.equal(valid.ok && valid.value.academic.semesterNumber, 3);

    assert.deepEqual(resolveSubjectHubContext({ subjectId: "not-a-uuid", subjects: tree, profile }), { ok: false, reason: "invalid_subject" });
    assert.deepEqual(resolveSubjectHubContext({ subjectId: FOREIGN, subjects: tree, profile }), { ok: false, reason: "unauthorized_subject" });
  });

  it("keeps only modules that belong to the resolved subject and are active", () => {
    const selected = resolveSubjectHubContext({ subjectId: DS, searchParams: { module: DS_M2 }, subjects: tree, profile });
    assert.equal(selected.ok && selected.value.module?.id, DS_M2);

    const crossSubject = resolveSubjectHubContext({ subjectId: DS, searchParams: { module: OS_M1 }, subjects: tree, profile });
    assert.equal(crossSubject.ok && crossSubject.value.module, null);

    const inactive = resolveSubjectHubContext({ subjectId: DS, searchParams: { module: INACTIVE_MODULE }, subjects: tree, profile });
    assert.equal(inactive.ok && inactive.value.module, null);
  });

  it("builds contextual links with canonical subject/module parameters for existing domains", () => {
    assert.equal(buildSubjectHubHref(DS, DS_M1), `/subjects/${DS}?module=${DS_M1}`);
    const links = buildSubjectHubLinks({ profile, subjectId: DS, moduleId: DS_M1 });
    assert.equal(links.notes, `/student-corner?subject=${DS}&module=${DS_M1}`);
    assert.equal(links.pyqs, `/pyqs?branch=${BRANCH}&scheme=${SCHEME}&semester=${SEM}&subject=${DS}`);
    assert.equal(links.importantQuestions, `/important-questions?subject=${DS}&module=${DS_M1}`);
    assert.equal(links.answers, `/answers?subject=${DS}&module=${DS_M1}`);
    assert.equal(links.examPrep, `/exam-prep?subject=${DS}&module=${DS_M1}`);
    assert.equal(links.studyPlan, `/study-plan?subject=${DS}&module=${DS_M1}`);
  });

  it("composes one bounded server-side count per domain and does not force module scope onto PYQs", async () => {
    const resolved = resolveSubjectHubContext({ subjectId: DS, searchParams: { module: DS_M1 }, subjects: tree, profile });
    assert.equal(resolved.ok, true);
    const calls: { name: string; payload: unknown }[] = [];
    const deps: SummaryDeps = {
      async countNotes(_db, _scope, filters) {
        calls.push({ name: "notes", payload: filters });
        return 3;
      },
      async countPyqs(_db, filters) {
        calls.push({ name: "pyqs", payload: filters });
        assert.ok(!("moduleId" in filters), "PYQ domain must remain subject-level only");
        return 2;
      },
      async countImportantQuestions(_db, _scope, filters) {
        calls.push({ name: "importantQuestions", payload: filters });
        return 5;
      },
      async countAnswers(_db, params) {
        calls.push({ name: "answers", payload: params.filters });
        return 1;
      },
      async getStudyPlan(_ctx, scope) {
        calls.push({ name: "studyPlan", payload: scope });
        return {
          ok: true,
          value: {
            degraded: false,
            completedTaskIds: ["task-1"],
            startHere: { id: "task-2", title: "Review Trees" },
            allDoneFallback: null,
            plan: { tasks: [{ id: "task-1" }, { id: "task-2" }] },
          },
        } as never;
      },
    };

    const summary = await loadSubjectResourceSummary({ db: {} as never, user: { id: U(900) }, profile }, resolved.value, deps);
    assert.equal(summary.notes.count, 3);
    assert.equal(summary.pyqs.count, 2);
    assert.equal(summary.pyqs.moduleUnsupported, true);
    assert.equal(summary.importantQuestions.count, 5);
    assert.equal(summary.answers.count, 1);
    assert.equal(summary.studyPlan.count, 2);
    assert.equal(summary.studyPlan.completedToday, 1);
    assert.equal(summary.studyPlan.nextTaskTitle, "Review Trees");
    assert.deepEqual(calls.map((call) => call.name).sort(), ["answers", "importantQuestions", "notes", "pyqs", "studyPlan"].sort());
    assert.equal(calls.length, 5, "summary must not loop over modules/resources or issue N+1 domain queries");
    assert.deepEqual(calls.find((call) => call.name === "notes")?.payload, { subjectId: DS, moduleId: DS_M1 });
    assert.deepEqual(calls.find((call) => call.name === "importantQuestions")?.payload, { subjectId: DS, moduleId: DS_M1 });
  });

  it("subject-level resources include semester-wide notes while module resources do not", async () => {
    const resolved = resolveSubjectHubContext({ subjectId: DS, searchParams: {}, subjects: tree, profile });
    assert.equal(resolved.ok, true);
    let notePayload: unknown;
    const deps: SummaryDeps = {
      async countNotes(_db, _scope, filters) { notePayload = filters; return 4; },
      async countPyqs() { return 0; },
      async countImportantQuestions() { return 0; },
      async countAnswers() { return 0; },
      async getStudyPlan() {
        return { ok: true, value: { degraded: false, completedTaskIds: [], startHere: null, allDoneFallback: null, plan: { tasks: [] } } } as never;
      },
    };
    await loadSubjectResourceSummary({ db: {} as never, user: { id: U(901) }, profile }, resolved.value, deps);
    assert.deepEqual(notePayload, { subjectId: DS, includeSemesterWide: true });
  });

  it("empty and unavailable summaries are truthful and do not display fake zero counts", () => {
    assert.equal(resourceCountText("pyqs", { count: 0, status: "available", scope: "subject", moduleUnsupported: false }), "No published PYQs are currently available for this subject.");
    assert.doesNotMatch(resourceCountText("notes", { count: 0, status: "available", scope: "subject", moduleUnsupported: false }), /^0\b/);
    assert.equal(resourceCountText("answers", { count: null, status: "unavailable", scope: "module", moduleUnsupported: false }), "Temporarily unavailable");
  });

  it("summary payload contains no admin metadata, storage keys, checksums, R2 paths, or AI/provider fields", async () => {
    const resolved = resolveSubjectHubContext({ subjectId: DS, searchParams: {}, subjects: tree, profile });
    assert.equal(resolved.ok, true);
    const deps: SummaryDeps = {
      async countNotes() { return 0; },
      async countPyqs() { return 0; },
      async countImportantQuestions() { return 0; },
      async countAnswers() { return 0; },
      async getStudyPlan() {
        return { ok: true, value: { degraded: false, completedTaskIds: [], startHere: null, allDoneFallback: null, plan: { tasks: [] } } } as never;
      },
    };
    const summary = await loadSubjectResourceSummary({ db: {} as never, user: { id: U(902) }, profile }, resolved.value, deps);
    const json = JSON.stringify(summary).toLowerCase();
    for (const forbidden of ["admin_notes", "storage_key", "r2://", "checksum", "source_url", "provider_secret", "openai", "gemini", "groq", "embedding"]) {
      assert.ok(!json.includes(forbidden), `${forbidden} leaked into subject summary`);
    }
  });
});
