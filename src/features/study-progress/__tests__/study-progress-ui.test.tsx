/** Phase 16 — /progress components server-rendered against DTO fixtures. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { PreparationRecentProgress } from "@/components/exam-prep/preparation-recent-progress";
import { APP_NAV_LINKS, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import { ContinueStudyingCard } from "@/components/study-progress/continue-studying";
import { ProgressView } from "@/components/study-progress/progress-view";
import { RecentActivity } from "@/components/study-progress/recent-activity";
import { SubjectProgressList } from "@/components/study-progress/subject-progress";

import type { HistoryItem, StudyProgressOverview } from "../types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const USER = U(777);

const item = (o: Partial<HistoryItem>): HistoryItem => ({ id: "attempt:" + U(1), kind: "exam_completed", at: "2026-09-10T04:30:00Z", title: "Completed exam", detail: "Data Structures · Module 2", subjectId: U(2), subjectName: "Data Structures", moduleId: U(3), moduleNumber: 2, moduleName: "Stacks", score: { score: 16, total: 20 }, taskType: null, href: `/quiz/result/${U(1)}`, contextHref: null, ...o });
const overview: StudyProgressOverview = {
  window: "recent",
  totals: { tasksCompleted: 3, quizzesCompleted: 2, examsCompleted: 1, modulesWithRecentActivity: 4 },
  continueStudying: { source: "start_here", title: "Practice quiz — Module 3", reason: "Accuracy 40% over 10 questions.", href: "/quiz", cta: "Practice now" },
  days: [
    { date: "2026-09-10", label: "Today", items: [item({}), item({ id: "task:" + U(4), kind: "study_task_completed", title: "Completed study task: module revision", score: null, taskType: "REVIEW_MODULE", href: "/student-corner", at: "2026-09-10T03:00:00Z" })] },
    { date: "2026-09-09", label: "Yesterday", items: [item({ id: "attempt:" + U(5), kind: "quiz_completed", title: "Completed quiz", score: { score: 3, total: 5 }, at: "2026-09-09T10:00:00Z" })] },
  ],
  truncated: false,
  subjects: [
    { subjectId: U(2), subjectName: "Data Structures", subjectCode: "BCS304", moduleCount: 5, modulesWithActivity: 4, tasksCompleted: 3, quizzesCompleted: 3, lastActivityAt: "2026-09-10T04:30:00Z", lastAccuracy: 78 },
    { subjectId: U(6), subjectName: "DBMS", subjectCode: null, moduleCount: 5, modulesWithActivity: 0, tasksCompleted: 0, quizzesCompleted: 0, lastActivityAt: null, lastAccuracy: null },
  ],
  degraded: false,
  generatedAt: "2026-09-10T06:00:00Z",
};

describe("Study progress UI (Phase 16)", () => {
  it("full page: continue, summary, grouped activity with authoritative scores, subject progress, revision links; no user id", () => {
    const h = html(<ProgressView overview={overview} />);
    const t = text(h);
    assert.match(t, /Continue studying Practice quiz — Module 3/);
    assert.ok(h.includes('data-continue-source="start_here"'));
    assert.match(t, /Study tasks completed 3/);
    assert.match(t, /Quizzes completed 2/);
    assert.match(t, /Exams completed 1/);
    assert.match(t, /Modules with activity \(30 days\) 4/);
    assert.match(t, /Today .*Completed exam — 16\/20/);
    assert.match(t, /Yesterday .*Completed quiz — 3\/5/);
    assert.match(t, /Completed study task: module revision/);
    assert.ok(h.includes(`href="/quiz/result/${U(1)}"`));
    assert.ok(h.includes('<time dateTime="2026-09-10"'));
    assert.match(t, /Modules with activity 4 \/ 5/);
    assert.match(t, /Last accuracy 78%/);
    assert.match(t, /Last accuracy —/);
    assert.match(t, /No activity yet/);
    assert.doesNotMatch(t, /mastered/i);
    assert.ok(h.includes('href="/answers?saved=true"') && h.includes('href="/important-questions"') && h.includes('href="/quiz?mode=exam"'));
    assert.ok(h.includes(`href="/exam-prep?subject=${U(2)}"`));
    assert.ok(!h.includes(USER));
    assert.ok(h.includes('aria-labelledby="activity-heading"') && h.includes('aria-labelledby="subjects-heading"'));
    assert.match(h, /aria-current="page"[^>]*href="\/progress"/);
    assert.ok(h.includes('href="/progress?range=all"'));
  });

  it("empty state, degraded notice, truncation note, no-continue fallback", () => {
    const empty: StudyProgressOverview = { ...overview, days: [], continueStudying: null, degraded: true, truncated: true, totals: { tasksCompleted: 0, quizzesCompleted: 0, examsCompleted: 0, modulesWithRecentActivity: 0 } };
    const h = html(<ProgressView overview={empty} />);
    const t = text(h);
    assert.match(t, /No activity in the last 30 days/);
    assert.match(t, /Opening a page doesn't count/);
    assert.match(t, /Nothing to resume yet/);
    assert.ok(h.includes('href="/study-plan"'));
    assert.match(t, /study plan couldn't be loaded/);
    const all = html(<RecentActivity days={[item({})].map((i) => ({ date: "2026-09-10", label: "Today", items: [i] }))} window="all" truncated={true} />);
    assert.match(text(all), /Showing the most recent 100 activities/);
    assert.match(text(html(<RecentActivity days={[]} window="all" truncated={false} />)), /No activity yet/);
  });

  it("continue variants: in-progress exam resume points at the exam route", () => {
    const h = html(<ContinueStudyingCard item={{ source: "in_progress_exam", title: "Resume your exam", reason: "5 questions, timer still running.", href: `/quiz/exam/${U(9)}`, cta: "Resume exam" }} />);
    assert.ok(h.includes(`href="/quiz/exam/${U(9)}"`));
    assert.match(text(h), /Resume exam/);
  });

  it("subject progress uses activity wording and relative times", () => {
    const h = text(html(<SubjectProgressList subjects={overview.subjects} now={new Date("2026-09-10T06:00:00Z")} />));
    assert.match(h, /Recent revision 2 h ago/);
    assert.match(h, /Tasks completed 3/);
  });

  it("exam prep recent-progress card: scoped items, continue CTA, link to /progress", () => {
    const h = html(<PreparationRecentProgress summary={{ items: [item({})], continueStudying: overview.continueStudying }} subjectName="Data Structures" now={new Date("2026-09-10T06:00:00Z")} />);
    const t = text(h);
    assert.match(t, /Recent progress in Data Structures/);
    assert.match(t, /Completed exam 16\/20/);
    assert.ok(h.includes('href="/progress"') && h.includes('href="/quiz"'));
    assert.match(text(html(<PreparationRecentProgress summary={{ items: [], continueStudying: null }} subjectName={null} now={new Date()} />)), /No completed quizzes, exams or study tasks in the last 30 days/);
  });

  it("route/nav: /progress is a server page, protected in proxy, reachable from nav + user menu + dashboard; mobile bar stays at 6", async () => {
    const page = await readFile("src/app/(protected)/(app)/progress/page.tsx", "utf8");
    assert.match(page, /requireOnboardedUser\(\)/);
    assert.match(page, /getMyStudyProgress\(/);
    assert.doesNotMatch(page, /"use client"/);
    assert.match(await readFile("src/proxy.ts", "utf8"), /"\/progress",/);
    assert.ok(APP_NAV_LINKS.some((l) => l.href === "/progress" && l.label === "Progress" && l.mobile === false));
    assert.equal(MOBILE_NAV_LINKS.length, 6);
    assert.match(await readFile("src/components/layout/user-menu.tsx", "utf8"), /href="\/progress"/);
    assert.match(await readFile("src/components/dashboard/quick-actions.tsx", "utf8"), /href: "\/progress"/);
  });

  it("performance isolation: analytics source loader never reads study_progress", async () => {
    const perf = await readFile("src/lib/data/performance.ts", "utf8");
    assert.doesNotMatch(perf, /study_progress/);
    const metrics = await readFile("src/features/performance/metrics.ts", "utf8");
    assert.doesNotMatch(metrics, /study_progress/);
  });
});
