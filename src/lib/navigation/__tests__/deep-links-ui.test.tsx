/** Phase 17 — contextual UI: scope selector, performance links, IQ preselect, progress "Prepare", route audit. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { StudentQuestionList } from "@/components/important-questions/student-question-list";
import { FocusAreas } from "@/components/performance/highlight-areas";
import { ModulePerformanceRow } from "@/components/performance/module-performance-row";
import { SubjectPerformanceCard } from "@/components/performance/subject-performance-card";
import { StudyPlanScope } from "@/components/study-planner/study-plan-scope";
import { StudyPlanView } from "@/components/study-planner/study-plan-view";
import { RecentActivity } from "@/components/study-progress/recent-activity";
import type { ModulePerformance, SubjectPerformance } from "@/features/performance/types";
import type { StudyPlan } from "@/features/study-planner/types";
import type { HistoryItem } from "@/features/study-progress/types";
import type { SubjectWithModules } from "@/types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DS = U(1), DS_M1 = U(11), DS_M3 = U(13), OS = U(2);
const SUBJECTS = [
  { id: DS, name: "Data Structures", code: "BCS304", modules: [{ id: DS_M1, name: "Arrays", number: 1 }, { id: DS_M3, name: "Trees", number: 3 }] },
  { id: OS, name: "Operating Systems", code: null, modules: [] },
];
const mod = (o: Partial<ModulePerformance>): ModulePerformance => ({ moduleId: DS_M3, moduleNumber: 3, moduleName: "Trees", subjectId: DS, subjectName: "Data Structures", attempts: 2, completedAttempts: 2, questionsAttempted: 10, correctAnswers: 3, incorrectAnswers: 7, accuracy: 30, answersGenerated: 0, lastActivityAt: null, status: "needs_improvement", ...o });
const subj = (o: Partial<SubjectPerformance>): SubjectPerformance => ({ subjectId: DS, subjectName: "Data Structures", subjectCode: "BCS304", attempts: 2, completedAttempts: 2, questionsAttempted: 10, correctAnswers: 3, incorrectAnswers: 7, accuracy: 30, answersGenerated: 0, lastActivityAt: null, modules: [mod({})], status: "needs_improvement", ...o });

describe("Contextual navigation UI (Phase 17)", () => {
  it("Study plan scope selector: All + subjects, then All modules + modules; selected state via aria-current + text, not colour alone", () => {
    const h = html(<StudyPlanScope subjects={SUBJECTS} subjectId={DS} moduleId={DS_M3} />);
    assert.ok(h.includes('data-study-plan-scope="module"'));
    assert.ok(h.includes('href="/study-plan"') && h.includes(`href="/study-plan?subject=${DS}"`) && h.includes(`href="/study-plan?subject=${DS}&amp;module=${DS_M1}"`));
    assert.match(h, new RegExp(`aria-current="true"[^>]*href="/study-plan\\?subject=${DS}&amp;module=${DS_M3}"`));
    assert.equal((h.match(/aria-current="true"/g) ?? []).length, 2, "one selected subject + one selected module");
    assert.match(text(h), /Module 3 — Trees \(selected\)/);
    assert.match(text(h), /Showing tasks for Data Structures · Module 3 — Trees/);
    assert.match(h, /aria-label="Module of Data Structures"/);
    const all = html(<StudyPlanScope subjects={SUBJECTS} subjectId={null} moduleId={null} />);
    assert.ok(all.includes('data-study-plan-scope="all"'));
    assert.match(all, /aria-current="true"[^>]*href="\/study-plan"/);
    assert.ok(!all.includes("All modules"), "module row only after a subject is chosen");
    assert.equal(html(<StudyPlanScope subjects={[]} subjectId={null} moduleId={null} />), "");
  });

  it("scoped plan with no tasks → honest empty state linking to the wider scope and exam prep (no invented task)", () => {
    const plan: StudyPlan = { summary: { state: "active", totalTasks: 0, byPriority: { P1: 0, P2: 0, P3: 0, P4: 0 }, modulesNotAttempted: 0, modulesNeedingImprovement: 0 }, startHere: null, tasks: [], quickRevision: [], generatedAt: "2026-09-10T00:00:00Z" };
    const h = html(<StudyPlanView plan={plan} degraded={false} scope={{ subjectId: DS, moduleId: DS_M3 }} />);
    assert.ok(h.includes('data-scope-empty="true"'));
    assert.match(text(h), /No tasks for this module in today's plan/);
    assert.ok(h.includes(`href="/study-plan?subject=${DS}"`), "widen to subject");
    assert.ok(h.includes(`href="/exam-prep?subject=${DS}&amp;module=${DS_M3}"`), "exam prep keeps context");
    assert.ok(!h.includes("data-start-here="), "no Start Here card for an empty scope");
  });

  it("Performance: module row links (practice / IQ / study plan) and subject 'View subject' carry ids with meaningful names", () => {
    const row = html(<ModulePerformanceRow module={mod({})} />);
    assert.ok(row.includes(`href="/quiz?subject=${DS}&amp;module=${DS_M3}"`));
    assert.ok(row.includes(`href="/important-questions?subject=${DS}&amp;module=${DS_M3}"`));
    assert.ok(row.includes(`href="/study-plan?subject=${DS}&amp;module=${DS_M3}"`));
    assert.match(text(row), /Practice Data Structures — Module 3 — Trees/);
    assert.match(row, /aria-label="Actions for Data Structures — Module 3 — Trees"/);
    const card = html(<SubjectPerformanceCard subject={subj({})} />);
    assert.ok(card.includes(`href="/exam-prep?subject=${DS}"`));
    assert.match(text(card), /View subject : Data Structures in Exam Prep/);
    const focus = html(<FocusAreas subject={subj({})} module={mod({})} />);
    assert.ok(focus.includes(`href="/quiz?subject=${DS}&amp;module=${DS_M3}"`) && focus.includes(`href="/exam-prep?subject=${DS}"`));
    assert.match(text(focus), /Practice Data Structures — Module 3/);
    assert.match(text(focus), /Prepare Data Structures/);
  });

  it("Important Questions: validated context preselects subject + module (SSR, no client state needed) and keeps module list scoped", () => {
    const questions = [
      { id: U(50), subject_id: DS, module_id: DS_M3, question: "Explain AVL rotations", priority: "high", marks: 10, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
      { id: U(51), subject_id: DS, module_id: DS_M1, question: "Array vs linked list", priority: "medium", marks: 5, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
    ] as unknown as React.ComponentProps<typeof StudentQuestionList>["questions"];
    const tree = SUBJECTS as unknown as SubjectWithModules[];
    const h = html(<StudentQuestionList questions={questions} subjects={tree} initialContext={{ subjectId: DS, moduleId: DS_M3 }} />);
    assert.match(h, new RegExp(`<select[^>]*id="iq-subject"[\\s\\S]*?<option[^>]*value="${DS}"[^>]*selected`), "subject preselected");
    assert.match(h, new RegExp(`<select[^>]*id="iq-module"[\\s\\S]*?<option[^>]*value="${DS_M3}"[^>]*selected`), "module preselected");
    const t = text(h);
    assert.match(t, /1 of 2 questions/);
    assert.ok(t.includes("Explain AVL rotations") && !t.includes("Array vs linked list"), "only the selected module's questions");
    const subjOnly = text(html(<StudentQuestionList questions={questions} subjects={tree} initialContext={{ subjectId: DS, moduleId: null }} />));
    assert.match(subjOnly, /2 of 2 questions/);
    const none = text(html(<StudentQuestionList questions={questions} subjects={tree} />));
    assert.match(none, /2 of 2 questions/);
  });

  it("Progress: 'Prepare' CTA only when the item resolved to a subject; result link untouched", () => {
    const item = (o: Partial<HistoryItem>): HistoryItem => ({ id: "attempt:" + U(1), kind: "exam_completed", at: "2026-09-10T04:30:00Z", title: "Completed exam", detail: "Data Structures · Module 3", subjectId: DS, subjectName: "Data Structures", moduleId: DS_M3, moduleNumber: 3, moduleName: "Trees", score: { score: 16, total: 20 }, taskType: null, href: `/quiz/result/${U(1)}`, contextHref: `/exam-prep?subject=${DS}&module=${DS_M3}`, ...o });
    const h = html(<RecentActivity days={[{ date: "2026-09-10", label: "Today", items: [item({}), item({ id: "task:" + U(2), kind: "study_task_completed", title: "Completed study task: saved answers review", detail: null, subjectId: null, subjectName: null, moduleId: null, moduleNumber: null, moduleName: null, score: null, href: "/answers?saved=true", contextHref: null })] }]} window="recent" truncated={false} />);
    assert.ok(h.includes(`href="/quiz/result/${U(1)}"`));
    assert.equal((h.match(/href="\/exam-prep\?subject=/g) ?? []).length, 1, "only the item with context gets Prepare");
    assert.match(text(h), /Prepare : Data Structures · Module 3/);
    assert.ok(h.includes('href="/answers?saved=true"'));
  });

  it("ExamPrepLinkCard carries context when given, base route otherwise", () => {
    assert.ok(html(<ExamPrepLinkCard title="t" description="d" cta="Go" subjectId={DS} moduleId={DS_M3} />).includes(`href="/exam-prep?subject=${DS}&amp;module=${DS_M3}"`));
    assert.ok(html(<ExamPrepLinkCard title="t" description="d" cta="Go" />).includes('href="/exam-prep"'));
  });

  it("route audit: every contextual page resolves ?subject/?module against the session tree; no page queries a URL id directly", async () => {
    const pages: [string, RegExp][] = [
      ["src/app/(protected)/(app)/quiz/page.tsx", /academicContextFromParams\(params, activeSubjects\)/],
      ["src/app/(protected)/(app)/important-questions/page.tsx", /academicContextFromParams\(params, subjects\.ok \? subjects\.items : \[\]\)/],
      ["src/app/(protected)/(app)/study-plan/page.tsx", /academicContextFromParams\(params, subjects\)/],
      ["src/app/(protected)/(app)/student-corner/page.tsx", /parseResourceFilters\(params, subjects\)/],
      ["src/app/(protected)/(app)/exam-prep/page.tsx", /getExamPrepWorkspace|resolveSelection|loadExamPrep/],
    ];
    for (const [p, re] of pages) {
      const src = await readFile(p, "utf8");
      assert.match(src, /requireOnboardedUser\(\)/, p);
      assert.match(src, re, p);
      assert.doesNotMatch(src, /getSubject\(|getModule\(|\.eq\("id", (params|searchParams)/, `${p} must not look up URL ids`);
    }
    const lib = await readFile("src/features/answers/library.ts", "utf8");
    assert.doesNotMatch(lib, /getSubject\(/, "answers resolves the subject from the semester list, not by id");
    const proxy = await readFile("src/proxy.ts", "utf8");
    for (const r of ["/quiz", "/study-plan", "/progress", "/performance"]) assert.ok(proxy.includes(`"${r}",`), r);
  });
});
