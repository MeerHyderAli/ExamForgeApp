import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SubjectResourceHub } from "@/components/subjects/subject-resource-hub";
import type { SubjectResourceSummary } from "../resource-summary";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const subjectId = U(10);
const moduleId = U(11);

function summary(): SubjectResourceSummary {
  return {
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
      modules: [{ id: moduleId, subject_id: subjectId, name: "Arrays", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z" }],
    },
    module: { id: moduleId, subject_id: subjectId, name: "Arrays", number: 1, is_active: true, created_at: "2026-09-01T00:00:00Z" },
    academic: { schemeName: "2022 Scheme", branchName: "Computer Science", semesterNumber: 3 },
    notes: { count: 3, status: "available", scope: "module", moduleUnsupported: false },
    pyqs: { count: 0, status: "available", scope: "subject", moduleUnsupported: true },
    importantQuestions: { count: 5, status: "available", scope: "module", moduleUnsupported: false },
    answers: { count: 1, status: "available", scope: "module", moduleUnsupported: false },
    studyPlan: { count: 2, completedToday: 1, nextTaskTitle: "Review Arrays", status: "available", scope: "module", moduleUnsupported: false },
    examPrepAvailable: true,
    links: {
      notes: `/student-corner?subject=${subjectId}&module=${moduleId}`,
      pyqs: `/pyqs?branch=${U(2)}&scheme=${U(1)}&semester=${U(3)}&subject=${subjectId}`,
      importantQuestions: `/important-questions?subject=${subjectId}&module=${moduleId}`,
      answers: `/answers?subject=${subjectId}&module=${moduleId}`,
      examPrep: `/exam-prep?subject=${subjectId}&module=${moduleId}`,
      studyPlan: `/study-plan?subject=${subjectId}&module=${moduleId}`,
    },
  };
}

describe("Subject resource hub UI", () => {
  it("renders accessible headings, contextual links, empty states, and no private metadata", () => {
    const html = renderToStaticMarkup(<SubjectResourceHub summary={summary()} hasPremiumResources={false} />);
    assert.match(html, /<h1[^>]*>Data Structures<\/h1>/);
    assert.match(html, /Academic Resource Overview/);
    assert.match(html, /Module context/);
    assert.match(html, /Student Corner resources/);
    assert.match(html, /Previous Year Question Papers/);
    assert.match(html, /Important Questions/);
    assert.match(html, /Answers/);
    assert.match(html, /Exam Preparation/);
    assert.match(html, /Study Plan/);
    assert.match(html, /Search this subject/);
    assert.match(html, new RegExp(`href="/search\\?subject=${subjectId}&amp;module=${moduleId}`));
    assert.match(html, /href="\/student-corner\?subject=/);
    assert.match(html, /href="\/exam-prep\?subject=/);
    assert.match(html, /href="\/study-plan\?subject=/);
    assert.match(html, /Subject-level; this domain is not module-scoped/);
    assert.match(html, /No published PYQs are currently available for this subject\./);
    assert.doesNotMatch(html, />0 published/);
    for (const forbidden of ["admin_notes", "storage_key", "checksum", "r2://", "provider_secret", "openai", "gemini", "groq", "embedding"]) {
      assert.doesNotMatch(html.toLowerCase(), new RegExp(forbidden));
    }
  });
});
