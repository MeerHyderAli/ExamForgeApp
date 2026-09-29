/** Phase 12C — /study-plan components server-rendered against StudyPlan DTO fixtures. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { APP_NAV_LINKS, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import { PerformanceDashboard } from "@/components/performance/performance-dashboard";
import { PriorityBadge } from "@/components/study-planner/priority-badge";
import { QuickRevision } from "@/components/study-planner/quick-revision";
import { StudyPlanTasks } from "@/components/study-planner/study-plan-tasks";
import { StudyPlanView } from "@/components/study-planner/study-plan-view";
import type { StudentPerformanceAnalytics } from "@/features/performance/types";
import type { StudyPlan, StudyPlanTask } from "../types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const T = (o: Partial<StudyPlanTask> & Pick<StudyPlanTask, "id" | "type" | "priority" | "title" | "action">): StudyPlanTask => ({
  reason: "Because.",
  subjectId: "ds",
  subjectName: "Data Structures",
  moduleId: "ds-m1",
  moduleName: "Arrays",
  moduleNumber: 1,
  effort: "medium",
  ...o,
});
const TASKS: StudyPlanTask[] = [
  T({ id: "PRACTICE_QUIZ:ds:ds-m1", type: "PRACTICE_QUIZ", priority: "P1", title: "Practice quiz — Module 1 (Data Structures)", action: "practice_quiz", reason: "Your quiz accuracy here is 30% over 10 questions — below your average threshold." }),
  T({ id: "REVIEW_IMPORTANT_QUESTIONS:ds:ds-m1", type: "REVIEW_IMPORTANT_QUESTIONS", priority: "P1", title: "Review important questions — Module 1 (Data Structures)", action: "view_important_questions" }),
  T({ id: "STUDY_MATERIAL:ds:-", type: "STUDY_MATERIAL", priority: "P1", title: "Study resources — Data Structures", action: "explore_subject", moduleId: null, moduleName: null, moduleNumber: null, effort: "deep" }),
  T({ id: "REVIEW_SAVED_ANSWERS:-:-", type: "REVIEW_SAVED_ANSWERS", priority: "P3", title: "Revise your saved answers", action: "review_answers", subjectId: null, subjectName: null, moduleId: null, moduleName: null, moduleNumber: null, effort: "quick" }),
];
const PLAN: StudyPlan = {
  summary: { state: "partial", totalTasks: 4, byPriority: { P1: 3, P2: 0, P3: 1, P4: 0 }, modulesNotAttempted: 2, modulesNeedingImprovement: 1 },
  startHere: TASKS[0],
  tasks: TASKS,
  quickRevision: [
    { id: "saved_answers", title: "Saved answers", detail: "3 answers you bookmarked", count: 3, action: "review_answers" },
    { id: "important_questions", title: "Important questions", detail: "12 published questions for your semester", count: 12, action: "view_important_questions" },
    { id: "resources", title: "Study resources", detail: "4 resources in Student Corner", count: 4, action: "explore_subject" },
    { id: "quiz", title: "Take a quiz", detail: "Any subject, any module — pick one and start.", count: null, action: "practice_quiz" },
  ],
  generatedAt: "2026-09-09T12:00:00.000Z",
};

describe("Study plan UI (Phase 12C)", () => {
  it("route: server page, requires onboarded user, validated scope params only; protected in proxy; loading/error present", async () => {
    const page = await readFile("src/app/(protected)/(app)/study-plan/page.tsx", "utf8");
    assert.match(page, /requireOnboardedUser\(\)/);
    assert.match(page, /getMyStudyPlanWithProgress\(\{ db, user: \{ id: user\.id \}, profile \}, context\)/, "Phase 16 overlay wraps the planner; Phase 17 passes the validated scope");
    assert.match(page, /academicContextFromParams\(params, subjects\)/, "URL ids resolve against the student's tree, never queried");
    assert.doesNotMatch(page, /"use client"/);
    assert.match(await readFile("src/proxy.ts", "utf8"), /"\/study-plan",/);
    const err = await readFile("src/app/(protected)/(app)/study-plan/error.tsx", "utf8");
    assert.match(err, /Try again/);
    assert.doesNotMatch(err, /error\.message|error\.stack/);
    assert.match(await readFile("src/app/(protected)/(app)/study-plan/loading.tsx", "utf8"), /StudyPlanSkeleton/);
  });

  it("Start here shows the first task with priority text, reason and CTA", () => {
    const h = html(<StudyPlanTasks tasks={TASKS} />);
    assert.ok(h.includes('data-start-here="PRACTICE_QUIZ:ds:ds-m1"'));
    assert.ok(h.includes("Start here"));
    assert.ok(h.includes("Critical"));
    assert.ok(h.includes("30% over 10 questions"));
    assert.ok(h.includes('href="/quiz?subject=ds&amp;module=ds-m1"'), "Phase 17: Start Here CTA carries the task's subject/module");
    assert.ok(h.includes('href="/search?subject=ds&amp;module=ds-m1"'), "Phase 41: Start Here can continue to contextual search without inventing filters");
    assert.ok(h.includes("Practice now"));
    assert.ok(h.includes("Find resources"));
  });

  it("Study plan lists tasks in DTO order with priority, subject/module, type, effort, reason, CTA, and a Mark done button", () => {
    const h = html(<StudyPlanTasks tasks={TASKS} />);
    const ids = [...h.matchAll(/data-task-id="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, TASKS.map((t) => t.id));
    const t = text(h);
    assert.match(t, /1\. Critical Practice quiz · Medium effort Data Structures · Module 1 — Arrays/);
    assert.match(t, /Study material · Deep effort/);
    assert.ok(h.includes('href="/important-questions?subject=ds&amp;module=ds-m1"'));
    assert.ok(h.includes('href="/student-corner?subject=ds"'));
    assert.ok(h.includes('href="/answers?saved=true"'));
    assert.ok(h.includes('href="/search?subject=ds&amp;module=ds-m1"'));
    assert.ok(h.includes('href="/search?subject=ds"'));
    assert.equal((h.match(/aria-pressed="false"/g) ?? []).length, 4);
    assert.match(h, /<button[^>]*type="button"[^>]*aria-pressed="false"/);
    assert.ok(h.includes("0 of 4 done today · saved to your progress"));
    assert.ok(h.includes('role="status"') && h.includes('aria-live="polite"'));
  });

  it("Phase 16: persisted completion — initial done ids render as done, Start Here advances, all-done fallback", async () => {
    const h = html(<StudyPlanTasks tasks={TASKS} initialCompleted={[TASKS[0].id]} />);
    assert.ok(h.includes(`data-start-here="${TASKS[1].id}"`), "Start Here skips the persisted completion");
    assert.equal((h.match(/aria-pressed="true"/g) ?? []).length, 1);
    assert.ok(h.includes("1 of 4 done today"));
    assert.match(text(h), /Mark not done/);
    const all = html(<StudyPlanTasks tasks={TASKS} initialCompleted={TASKS.map((t) => t.id)} allDoneFallback={{ title: "Take a quiz", href: "/quiz", cta: "Practice now" }} />);
    assert.ok(all.includes('data-start-here="all-done"'));
    assert.match(text(all), /All tasks in today(&#x27;|')s plan are done/);
    assert.ok(all.includes('href="/quiz"'));
    const src = await readFile("src/components/study-planner/study-plan-tasks.tsx", "utf8");
    assert.match(src, /completeStudyTaskAction/, "completion goes through the server action");
    assert.doesNotMatch(src, /localStorage|sessionStorage|supabase/i, "no client-side source of truth");
  });

  it("Quick revision renders only the provided items with the right routes", () => {
    const h = html(<QuickRevision items={PLAN.quickRevision} />);
    assert.equal((h.match(/data-quick-revision=/g) ?? []).length, 4);
    for (const href of ['href="/answers?saved=true"', 'href="/important-questions"', 'href="/student-corner"', 'href="/quiz"']) assert.ok(h.includes(href), href);
    assert.ok(h.includes("12 published questions"));
    const only = html(<QuickRevision items={[PLAN.quickRevision[3]]} />);
    assert.equal((only.match(/data-quick-revision=/g) ?? []).length, 1);
  });

  it("priority badges are text labels for all four levels", () => {
    for (const [p, label] of [["P1", "Critical"], ["P2", "High"], ["P3", "Normal"], ["P4", "Maintenance"]] as const) {
      const h = html(<PriorityBadge priority={p} />);
      assert.ok(h.includes(`data-priority="${p}"`) && h.includes(label), p);
    }
  });

  it("states: no_activity → baseline empty state; no_tasks → explore fallback; partial → full plan; degraded notice", () => {
    const empty = html(<StudyPlanView plan={{ ...PLAN, summary: { ...PLAN.summary, state: "no_activity", totalTasks: 0 }, tasks: [], startHere: null, quickRevision: [PLAN.quickRevision[3]] }} degraded={false} />);
    assert.ok(empty.includes("Build your study baseline"));
    for (const href of ['href="/quiz"', 'href="/important-questions"', 'href="/student-corner"']) assert.ok(empty.includes(href), href);
    assert.ok(!empty.includes("Start here") && !empty.includes("%"));

    const none = html(<StudyPlanView plan={{ ...PLAN, summary: { ...PLAN.summary, state: "no_tasks", totalTasks: 0 }, tasks: [], startHere: null }} degraded={false} />);
    assert.ok(none.includes("Explore your subjects") && none.includes("Open Student Corner"));
    assert.ok(!none.includes("Start here"));

    const full = html(<StudyPlanView plan={PLAN} degraded={true} />);
    assert.ok(full.includes('data-plan-state="partial"'));
    assert.ok(full.includes("Partial coverage"));
    assert.ok(full.includes("couldn&#x27;t be loaded") || full.includes("couldn't be loaded"));
    assert.ok(full.includes("Start here") && full.includes("Your study plan") && full.includes("Quick revision"));
    const scoped = html(<StudyPlanView plan={PLAN} degraded={false} scope={{ subjectId: "ds", moduleId: "ds-m1" }} />);
    assert.ok(scoped.includes("Find resources for this plan scope"));
    assert.ok(scoped.includes('href="/search?subject=ds&amp;module=ds-m1"'));
    const strong = html(<StudyPlanView plan={{ ...PLAN, summary: { ...PLAN.summary, state: "strong" } }} degraded={false} />);
    assert.ok(strong.includes("You&#x27;re in good shape") || strong.includes("You're in good shape"));
  });

  it("headings/sections are semantic and no ids or user data leak as text", () => {
    const h = html(<StudyPlanView plan={PLAN} degraded={false} />);
    assert.ok(!h.includes("<h1"));
    assert.ok((h.match(/<section aria-labelledby=/g) ?? []).length >= 3);
    assert.ok(!text(h).includes("ds-m1"));
    assert.ok(!h.includes(PLAN.generatedAt));
  });

  it("navigation: desktop/user-menu/quick-actions include Study Plan; mobile bar still six; /performance links to /study-plan", async () => {
    assert.ok(APP_NAV_LINKS.some((l) => l.href === "/study-plan" && l.label === "Study Plan"));
    assert.equal(MOBILE_NAV_LINKS.length, 6);
    assert.ok(!MOBILE_NAV_LINKS.some((l) => l.href === "/study-plan"));
    assert.match(await readFile("src/components/layout/user-menu.tsx", "utf8"), /href="\/study-plan"/);
    assert.match(await readFile("src/components/dashboard/quick-actions.tsx", "utf8"), /href: "\/study-plan"/);
    const a: StudentPerformanceAnalytics = {
      overview: { totalQuizAttempts: 1, completedQuizAttempts: 1, totalQuestionsAttempted: 10, totalCorrectAnswers: 5, totalIncorrectAnswers: 5, overallAccuracy: 50, answersGenerated: 0, savedAnswers: 0, activeSubjects: 1, strongestSubject: null, weakestSubject: null, lastStudyActivityAt: null },
      subjects: [],
      strongestSubject: null,
      weakestSubject: null,
      strongestModule: null,
      weakestModule: null,
      activity: { lastActivityAt: null, activityLast7Days: 0, activityLast30Days: 0, answersGeneratedLast7Days: 0, quizzesCompletedLast7Days: 0 },
      recommendations: [],
      computedAt: "2026-09-09T12:00:00.000Z",
    };
    const perf = html(<PerformanceDashboard analytics={a} />);
    assert.ok(perf.includes('href="/study-plan"') && perf.includes("Open Study Plan"));
    const emptyPerf = html(<PerformanceDashboard analytics={{ ...a, overview: { ...a.overview, totalQuizAttempts: 0, completedQuizAttempts: 0, totalQuestionsAttempted: 0, overallAccuracy: null } }} />);
    assert.ok(!emptyPerf.includes("Open Study Plan"), "new students see the performance empty state, not the plan link");
  });
});
