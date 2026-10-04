import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MySemesterCard } from "@/components/dashboard/my-semester-card";
import { APP_NAV_LINKS, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import { MySemesterDashboard } from "@/components/my-semester/my-semester-dashboard";
import type { MySemesterSummary } from "../summary";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const subjectId = U(10);

function summary(overrides: Partial<MySemesterSummary> = {}): MySemesterSummary {
  const base: MySemesterSummary = {
    academic: { schemeName: "2022 Scheme", branchName: "Computer Science", semesterNumber: 3 },
    subjects: [
      {
        subject: {
          id: subjectId,
          scheme_id: U(1),
          branch_id: U(2),
          semester_id: U(3),
          name: "Data Structures",
          code: "BCS301",
          credits: 4,
          is_active: true,
          created_at: "2026-09-01T00:00:00Z",
          modules: [{ id: U(11), subject_id: subjectId, name: "Arrays", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z" }],
        },
        activeModuleCount: 1,
        href: `/subjects/${subjectId}`,
        notes: { count: 2, available: true },
        pyqs: { count: 1, available: true },
        importantQuestions: { count: 5, available: true },
        answers: { count: 3, available: true },
        studyPlan: { count: 2, completedToday: 1, nextTaskTitle: "Review arrays", available: true },
        performance: { attemptedQuizzes: 3, accuracy: 80, status: "strong" },
        readiness: { status: "READY", label: "Ready" },
      },
    ],
    totals: { subjectCount: 1, subjectsWithNotes: 1, subjectsWithPyqs: 1, subjectsWithImportantQuestions: 1, subjectsWithAnswers: 1, subjectsWithStudyTasks: 1 },
    degraded: { notes: false, pyqs: false, importantQuestions: false, answers: false, studyPlan: false, performance: false, readiness: false },
  };
  return { ...base, ...overrides };
}

describe("My Semester UI", () => {
  it("renders a semantic, accessible semester dashboard and subject hub links without private metadata", () => {
    const html = renderToStaticMarkup(<MySemesterDashboard summary={summary()} filter="all" />);
    assert.match(html, /<h1[^>]*>My Semester<\/h1>/);
    assert.match(html, /Scheme: 2022 Scheme/);
    assert.match(html, /Branch: Computer Science/);
    assert.match(html, /Semester 3/);
    assert.match(html, /Resource coverage by subject/);
    assert.match(html, /Important Questions/);
    assert.doesNotMatch(html, /Study-plan/);
    assert.match(html, /Data Structures/);
    assert.match(html, /BCS301/);
    assert.match(html, /4 credits/);
    assert.match(html, /Open Subject/);
    assert.match(html, /Search your semester/);
    assert.match(html, /href="\/search"/);
    assert.match(html, new RegExp(`href="/subjects/${subjectId}`));
    assert.match(html, /3 completed quizzes · 80% accuracy/);
    assert.match(html, /Readiness:/);
    assert.match(html, /Review arrays/);
    for (const forbidden of ["admin_notes", "storage_key", "checksum", "r2://", "provider_secret", "openai", "gemini", "groq", "embedding"]) {
      assert.doesNotMatch(html.toLowerCase(), new RegExp(forbidden));
    }
  });

  it("renders empty states without implying university content is absent", () => {
    const html = renderToStaticMarkup(<MySemesterDashboard summary={summary({ subjects: [], totals: { subjectCount: 0, subjectsWithNotes: 0, subjectsWithPyqs: 0, subjectsWithImportantQuestions: 0, subjectsWithAnswers: 0, subjectsWithStudyTasks: 0 } })} filter="all" />);
    assert.match(html, /No active subjects are currently available for your semester\./);
    assert.doesNotMatch(html, /university has no/i);
  });


  it("keeps My Semester in primary desktop navigation without growing the mobile tab bar", () => {
    assert.ok(APP_NAV_LINKS.some((link) => link.href === "/my-semester" && link.label === "My Semester" && link.mobile === false));
    assert.equal(MOBILE_NAV_LINKS.length, 6);
    assert.ok(!MOBILE_NAV_LINKS.some((link) => link.href === "/my-semester"));
  });

  it("dashboard integration is a compact gateway, not a duplicate semester dashboard", () => {
    const html = renderToStaticMarkup(<MySemesterCard branchName="Computer Science" semesterNumber={3} subjectCount={6} />);
    assert.match(html, /My Semester/);
    assert.match(html, /Semester 3 · Computer Science · 6 subjects/);
    assert.match(html, /href="\/my-semester"/);
    assert.ok(!(html.includes("Notes") && html.includes("PYQs") && html.includes("Important Questions")), "dashboard card must not duplicate resource grid counts");
  });
});
