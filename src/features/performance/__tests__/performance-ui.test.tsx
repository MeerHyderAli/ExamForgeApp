/**
 * Phase 12B — Performance dashboard UI.
 *
 * Components are server-rendered with react-dom/server against Phase 12A
 * DTO fixtures (no browser, no DOM library). Route protection and data flow
 * are asserted on the route/proxy source plus a real-migration analytics run
 * through the mock Supabase for one onboarded student.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { AccuracyBar } from "@/components/performance/accuracy-bar";
import { FocusAreas, StrongestAreas } from "@/components/performance/highlight-areas";
import { PerformanceDashboard } from "@/components/performance/performance-dashboard";
import { PerformanceEmptyState } from "@/components/performance/performance-empty-state";
import { PerformanceOverview } from "@/components/performance/performance-overview";
import { PerformanceStats } from "@/components/performance/performance-stats";
import { PerformanceStatusBadge } from "@/components/performance/performance-status-badge";
import { StudyActivity } from "@/components/performance/study-activity";
import { StudyRecommendations } from "@/components/performance/study-recommendations";
import { SubjectPerformanceCard } from "@/components/performance/subject-performance-card";
import { SubjectPerformanceList } from "@/components/performance/subject-performance-list";
import { APP_NAV_LINKS, isActivePath, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import { MAX_RECOMMENDATIONS } from "../constants";
import { computePerformanceAnalytics, getStudentPerformanceAnalytics } from "../core";
import { recommendationHref } from "../links";
import type { ModulePerformance, PerformanceOverview as Overview, StudentPerformanceAnalytics, StudyActivitySummary, StudyRecommendation, SubjectPerformance } from "../types";

// ---------------------------------------------------------------- fixtures

const NOW = new Date("2026-09-09T12:00:00Z");

const mod = (o: Partial<ModulePerformance> & Pick<ModulePerformance, "moduleId" | "moduleNumber" | "moduleName" | "subjectId" | "subjectName">): ModulePerformance => ({
  attempts: 0,
  completedAttempts: 0,
  questionsAttempted: 0,
  correctAnswers: 0,
  incorrectAnswers: 0,
  accuracy: null,
  answersGenerated: 0,
  lastActivityAt: null,
  status: "insufficient_data",
  ...o,
});
const subj = (o: Partial<SubjectPerformance> & Pick<SubjectPerformance, "subjectId" | "subjectName">): SubjectPerformance => ({
  subjectCode: null,
  attempts: 0,
  completedAttempts: 0,
  questionsAttempted: 0,
  correctAnswers: 0,
  incorrectAnswers: 0,
  accuracy: null,
  answersGenerated: 0,
  lastActivityAt: null,
  modules: [],
  status: "insufficient_data",
  ...o,
});

const DS_MODULES: ModulePerformance[] = [
  mod({ moduleId: "ds-1", moduleNumber: 1, moduleName: "Arrays", subjectId: "ds", subjectName: "Data Structures", attempts: 1, completedAttempts: 1, questionsAttempted: 10, correctAnswers: 8, incorrectAnswers: 2, accuracy: 80, status: "strong" }),
  mod({ moduleId: "ds-2", moduleNumber: 2, moduleName: "Trees", subjectId: "ds", subjectName: "Data Structures", attempts: 1, completedAttempts: 1, questionsAttempted: 10, correctAnswers: 6, incorrectAnswers: 4, accuracy: 60, status: "average" }),
  mod({ moduleId: "ds-3", moduleNumber: 3, moduleName: "Graphs", subjectId: "ds", subjectName: "Data Structures", attempts: 1, completedAttempts: 1, questionsAttempted: 10, correctAnswers: 4, incorrectAnswers: 6, accuracy: 40, status: "needs_improvement" }),
  mod({ moduleId: "ds-4", moduleNumber: 4, moduleName: "Hashing", subjectId: "ds", subjectName: "Data Structures" }),
];
const DS = subj({ subjectId: "ds", subjectName: "Data Structures", subjectCode: "BCS304", attempts: 3, completedAttempts: 3, questionsAttempted: 30, correctAnswers: 18, incorrectAnswers: 12, accuracy: 60, status: "average", modules: DS_MODULES });
const OS = subj({ subjectId: "os", subjectName: "Operating Systems", modules: [mod({ moduleId: "os-1", moduleNumber: 1, moduleName: "Processes", subjectId: "os", subjectName: "Operating Systems" })] });
const TINY = subj({ subjectId: "m", subjectName: "Maths", attempts: 1, completedAttempts: 1, questionsAttempted: 2, correctAnswers: 2, incorrectAnswers: 0, accuracy: 100, status: "insufficient_data" });

const OVERVIEW: Overview = {
  totalQuizAttempts: 4,
  completedQuizAttempts: 3,
  totalQuestionsAttempted: 30,
  totalCorrectAnswers: 18,
  totalIncorrectAnswers: 12,
  overallAccuracy: 72.5,
  answersGenerated: 7,
  savedAnswers: 2,
  activeSubjects: 1,
  strongestSubject: DS,
  weakestSubject: DS,
  lastStudyActivityAt: "2026-09-08T10:00:00Z",
};
const ACTIVITY: StudyActivitySummary = { lastActivityAt: "2026-09-08T10:00:00Z", activityLast7Days: 12, activityLast30Days: 28, answersGeneratedLast7Days: 5, quizzesCompletedLast7Days: 3 };
const RECS: StudyRecommendation[] = [
  { id: "weak_module:ds-3", type: "weak_module", priority: 1, title: "Practice Module 3 — Data Structures", description: "Graphs: your current quiz accuracy is 40% over 10 questions.", subjectId: "ds", moduleId: "ds-3", action: "practice_quiz" },
  { id: "weak_subject:os", type: "weak_subject", priority: 2, title: "Review Operating Systems", description: "desc", subjectId: "os", moduleId: null, action: "view_important_questions" },
  { id: "start_subject:os", type: "start_subject", priority: 3, title: "Start practising Operating Systems", description: "desc", subjectId: "os", moduleId: null, action: "practice_quiz" },
  { id: "review_saved_answers", type: "review_saved_answers", priority: 4, title: "Review your saved answers", description: "desc", subjectId: null, moduleId: null, action: "review_answers" },
  { id: "start_studying", type: "start_subject", priority: 1, title: "Start studying", description: "desc", subjectId: "ds", moduleId: null, action: "explore_subject" },
];
const ANALYTICS: StudentPerformanceAnalytics = {
  overview: OVERVIEW,
  subjects: [DS, OS, TINY],
  strongestSubject: DS,
  weakestSubject: DS,
  strongestModule: DS_MODULES[0],
  weakestModule: DS_MODULES[2],
  activity: ACTIVITY,
  recommendations: RECS.slice(0, 4),
  computedAt: NOW.toISOString(),
};

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// ------------------------------------------------------------------ tests

describe("Performance dashboard UI (Phase 12B)", () => {
  describe("route", () => {
    it("/performance page requires an onboarded user, loads server-side, takes no URL input", async () => {
      const src = await readFile("src/app/(protected)/(app)/performance/page.tsx", "utf8");
      assert.match(src, /requireOnboardedUser\(\)/);
      assert.match(src, /getStudentPerformanceAnalytics\(\{ db, user: \{ id: user\.id \}, profile \}, \{ trendWindow \}\)/);
      // the only URL input is the validated trend window (Phase 13); still no client/browser data access
      assert.match(src, /parseTrendWindow\(/);
      assert.doesNotMatch(src, /"use client"|createBrowserClient|params\.(user|subject|semester)/);
      const proxy = await readFile("src/proxy.ts", "utf8");
      assert.match(proxy, /"\/performance",/);
    });
    it("route has loading and error boundaries without internal detail", async () => {
      const err = await readFile("src/app/(protected)/(app)/performance/error.tsx", "utf8");
      assert.match(err, /"use client"/);
      assert.match(err, /Something went wrong while loading your performance data/);
      assert.match(err, /onClick=\{reset\}/);
      assert.doesNotMatch(err, /error\.message|error\.stack|digest\}/);
      const loading = await readFile("src/app/(protected)/(app)/performance/loading.tsx", "utf8");
      assert.match(loading, /PerformanceSkeleton/);
    });
    it("full analytics DTO renders every section", () => {
      const h = html(<PerformanceDashboard analytics={ANALYTICS} />);
      for (const heading of ["Overall Performance", "Study statistics", "Recommended next steps", "Subject performance", "Focus areas", "Your strongest areas", "Study activity"]) {
        assert.ok(h.includes(heading), heading);
      }
    });
  });

  describe("overall performance", () => {
    it("renders accuracy as given with an accessible label", () => {
      const h = html(<PerformanceOverview overview={OVERVIEW} />);
      assert.ok(h.includes("72.5%"));
      assert.ok(h.includes('aria-label="Overall quiz accuracy: 72.5 percent"'));
      assert.ok(h.includes("Quiz accuracy"));
    });
    it("null accuracy shows an explicit no-data state, never 0%", () => {
      const h = html(<PerformanceOverview overview={{ ...OVERVIEW, overallAccuracy: null, totalQuestionsAttempted: 0 }} />);
      assert.ok(h.includes("No quiz data yet"));
      assert.ok(!h.includes("0%"));
    });
    it("hero and quick statistics render the DTO counts", () => {
      const h = text(html(<PerformanceOverview overview={OVERVIEW} />));
      assert.match(h, /Questions attempted 30/);
      assert.match(h, /Quiz attempts 4/);
      assert.match(h, /Quizzes completed 3/);
      const s = text(html(<PerformanceStats overview={OVERVIEW} />));
      assert.match(s, /Correct answers 18/);
      assert.match(s, /Incorrect answers 12/);
      assert.match(s, /Generated answers 7/);
      assert.match(s, /Saved answers 2/);
      assert.match(s, /Active subjects 1/);
    });
  });

  describe("subject performance", () => {
    it("renders all subjects in DTO order with code, accuracy, counts", () => {
      const h = html(<SubjectPerformanceList subjects={[DS, OS, TINY]} />);
      assert.ok(h.indexOf("Data Structures") < h.indexOf("Operating Systems"));
      assert.ok(h.indexOf("Operating Systems") < h.indexOf("Maths"));
      assert.ok(h.includes("BCS304"));
      assert.ok(h.includes("60%"));
      assert.match(text(h), /30 questions attempted · 3 quiz attempts/);
    });
    it("zero-activity subject shows 'Not attempted yet' and a neutral bar, not a 0% bar", () => {
      const h = html(<SubjectPerformanceCard subject={OS} />);
      assert.ok(h.includes("Not attempted yet"));
      assert.ok(h.includes("Not Enough Data"));
      assert.ok(!h.includes("0%"));
      assert.ok(h.includes('role="img" class="bg-muted h-2 w-full rounded-full border border-dashed"'));
      assert.ok(!h.includes('role="progressbar"'));
    });
    it("status badge renders the Phase 12A status as text + data attribute", () => {
      assert.match(html(<SubjectPerformanceCard subject={DS} />), /data-subject-status="average"/);
      const b = html(<PerformanceStatusBadge status="needs_improvement" />);
      assert.ok(b.includes('data-status="needs_improvement"'));
      assert.ok(b.includes("Needs Improvement"));
    });
  });

  describe("modules", () => {
    it("module breakdown renders every module with accuracy and status", () => {
      const h = html(<SubjectPerformanceCard subject={DS} defaultOpen />);
      for (const s of ["Module 1 — Arrays", "80%", "Strong", "Module 2 — Trees", "60%", "Average", "Module 3 — Graphs", "40%", "Needs Improvement", "Module 4 — Hashing", "Not attempted yet", "Not Enough Data"]) {
        assert.ok(h.includes(s), s);
      }
      assert.match(text(h), /10 questions attempted · 1 quiz completed/);
    });
    it("collapsed by default: panel hidden, button labelled", () => {
      const h = html(<SubjectPerformanceCard subject={DS} />);
      assert.ok(h.includes("View module performance"));
      assert.match(h, /<div id="[^"]+" hidden=""/);
    });
    it("aria-expanded and aria-controls reflect open state", () => {
      const closed = html(<SubjectPerformanceCard subject={DS} />);
      const open = html(<SubjectPerformanceCard subject={DS} defaultOpen />);
      assert.ok(closed.includes('aria-expanded="false"'));
      assert.ok(open.includes('aria-expanded="true"'));
      assert.ok(open.includes("Hide module performance"));
      const id = /aria-controls="([^"]+)"/.exec(open)![1];
      assert.ok(open.includes(`<div id="${id}">`), "panel shown when open");
      assert.ok(open.includes('type="button"'));
    });
  });

  describe("recommendations", () => {
    it("renders title, description and CTA for each DTO item", () => {
      const h = html(<StudyRecommendations recommendations={RECS.slice(0, 4)} />);
      assert.ok(h.includes("Practice Module 3 — Data Structures"));
      assert.ok(h.includes("your current quiz accuracy is 40%"));
      assert.ok(h.includes("Practice quiz"));
      assert.ok(h.includes("Review saved answers"));
      assert.equal((h.match(/data-recommendation-type=/g) ?? []).length, 4);
    });
    it("CTA routes map to existing routes only", () => {
      // Phase 17: subject/module context is carried; destinations re-validate it.
      assert.equal(recommendationHref({ action: "practice_quiz", subjectId: "ds" }), "/quiz?subject=ds");
      assert.equal(recommendationHref({ action: "practice_quiz", subjectId: "ds", moduleId: "ds-3" }), "/quiz?subject=ds&module=ds-3");
      assert.equal(recommendationHref({ action: "practice_quiz", subjectId: null }), "/quiz");
      assert.equal(recommendationHref({ action: "view_important_questions", subjectId: "os" }), "/important-questions?subject=os");
      assert.equal(recommendationHref({ action: "review_answers", subjectId: null }), "/answers?saved=true");
      assert.equal(recommendationHref({ action: "review_answers", subjectId: "ds", moduleId: "ds-1" }), "/answers?saved=true&subject=ds&module=ds-1");
      assert.equal(recommendationHref({ action: "explore_subject", subjectId: "ds" }), "/student-corner?subject=ds");
      assert.equal(recommendationHref({ action: "explore_subject", subjectId: null }), "/student-corner");
      const h = html(<StudyRecommendations recommendations={RECS} />);
      assert.ok(h.includes('href="/answers?saved=true"') || h.includes('href="/answers?saved=true&amp;subject='));
      assert.ok(h.includes('href="/student-corner?subject=ds"'));
    });
    it("UI never shows more than MAX_RECOMMENDATIONS", () => {
      const many = Array.from({ length: 9 }, (_, i) => ({ ...RECS[0], id: `r${i}` }));
      const h = html(<StudyRecommendations recommendations={many} />);
      assert.equal((h.match(/data-recommendation-type=/g) ?? []).length, MAX_RECOMMENDATIONS);
    });
  });

  describe("empty & partial states", () => {
    it("brand-new student sees the empty state with both actions, no analytics cards", () => {
      const a: StudentPerformanceAnalytics = {
        ...ANALYTICS,
        overview: { ...OVERVIEW, totalQuizAttempts: 0, completedQuizAttempts: 0, totalQuestionsAttempted: 0, totalCorrectAnswers: 0, totalIncorrectAnswers: 0, overallAccuracy: null, answersGenerated: 0, savedAnswers: 0, activeSubjects: 0, strongestSubject: null, weakestSubject: null, lastStudyActivityAt: null },
        recommendations: [RECS[4]],
      };
      const h = html(<PerformanceDashboard analytics={a} />);
      assert.ok(h.includes("Start tracking your progress"));
      assert.ok(h.includes('href="/quiz"'));
      assert.ok(h.includes('href="/student-corner"'));
      assert.ok(!h.includes("Study statistics"));
      assert.ok(!h.includes("Subject performance"));
      assert.ok(h.includes("Recommended next steps"));
      assert.ok(html(<PerformanceEmptyState />).includes("Explore study resources"));
    });
    it("answers without quizzes shows the quiz notice; tiny samples stay 'Not Enough Data'", () => {
      const a: StudentPerformanceAnalytics = {
        ...ANALYTICS,
        overview: { ...OVERVIEW, totalQuizAttempts: 0, completedQuizAttempts: 0, totalQuestionsAttempted: 0, overallAccuracy: null, activeSubjects: 0, strongestSubject: null, weakestSubject: null },
        subjects: [OS],
        strongestSubject: null,
        weakestSubject: null,
        strongestModule: null,
        weakestModule: null,
      };
      const h = html(<PerformanceDashboard analytics={a} />);
      assert.ok(h.includes("Quiz performance unavailable"));
      assert.ok(!h.includes("Overall Performance"));
      assert.ok(h.includes("Complete more quizzes to identify areas that need more practice."));
      assert.ok(h.includes("Complete more quizzes to identify your strongest areas."));
      const tiny = html(<SubjectPerformanceCard subject={TINY} />);
      assert.ok(tiny.includes("100%"));
      assert.ok(tiny.includes("Not Enough Data"));
      assert.ok(!tiny.includes("Strong<"));
    });
  });

  describe("activity & highlights", () => {
    it("activity metrics render as plain counts", () => {
      const t = text(html(<StudyActivity activity={ACTIVITY} />));
      assert.match(t, /Last 7 days 12 activities 3 quizzes completed 5 answers generated/);
      assert.match(t, /Last 30 days 28 activities/);
      const empty = text(html(<StudyActivity activity={{ lastActivityAt: null, activityLast7Days: 0, activityLast30Days: 0, answersGeneratedLast7Days: 0, quizzesCompletedLast7Days: 0 }} />));
      assert.match(empty, /0 activities/);
      assert.match(empty, /No activity recorded yet/);
    });
    it("focus / strongest sections show only Phase 12A picks", () => {
      const f = text(html(<FocusAreas subject={DS} module={DS_MODULES[2]} />));
      assert.match(f, /Needs attention Data Structures 60% accuracy/);
      assert.match(f, /Module to practise Module 3 — Graphs Data Structures 40% accuracy/);
      assert.doesNotMatch(f, /worst/i);
      const s = text(html(<StrongestAreas subject={null} module={DS_MODULES[0]} />));
      assert.match(s, /Strongest module Module 1 — Arrays/);
      assert.doesNotMatch(s, /Strongest subject/);
    });
  });

  describe("accessibility", () => {
    it("status labels contain text for every status", () => {
      for (const [status, label] of [["strong", "Strong"], ["average", "Average"], ["needs_improvement", "Needs Improvement"], ["insufficient_data", "Not Enough Data"]] as const) {
        const h = html(<PerformanceStatusBadge status={status} />);
        assert.ok(h.includes(`>${label}</span>`) || h.includes(`${label}</span>`), label);
        assert.ok(h.includes('aria-hidden="true"'), "icon decorative");
      }
    });
    it("progress indicators carry accessible labels and values", () => {
      const h = html(<AccuracyBar name="Data Structures" accuracy={72.5} status="average" />);
      assert.ok(h.includes('aria-label="Data Structures quiz accuracy: 72.5 percent"'));
      assert.ok(h.includes('aria-valuenow="72.5"'));
      const n = html(<AccuracyBar name="OS" accuracy={null} status="insufficient_data" />);
      assert.ok(n.includes('aria-label="OS: no quiz data yet"'));
    });
    it("expand controls are real buttons with a subject-specific accessible name", () => {
      const h = html(<SubjectPerformanceCard subject={DS} />);
      assert.match(h, /<button[^>]*type="button"[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"/);
      assert.ok(h.includes("for Data Structures"));
    });
    it("headings form a hierarchy (h2 sections, h3 cards) and sections are labelled", () => {
      const h = html(<PerformanceDashboard analytics={ANALYTICS} />);
      assert.ok(!h.includes("<h1"));
      assert.ok((h.match(/<section aria-labelledby=/g) ?? []).length >= 6);
      assert.ok(h.indexOf("<h2") < h.indexOf("<h3"));
    });
  });

  describe("navigation", () => {
    it("Performance is in desktop nav, user menu and quick actions; mobile bar stays at six", async () => {
      const link = APP_NAV_LINKS.find((l) => l.href === "/performance");
      assert.ok(link);
      assert.equal(link.label, "Performance");
      assert.equal(MOBILE_NAV_LINKS.length, 6);
      assert.ok(!MOBILE_NAV_LINKS.some((l) => l.href === "/performance"));
      assert.equal(APP_NAV_LINKS.filter((l) => l.href === "/performance").length, 1);
      assert.match(await readFile("src/components/layout/user-menu.tsx", "utf8"), /href="\/performance"/);
      assert.match(await readFile("src/components/dashboard/quick-actions.tsx", "utf8"), /href: "\/performance"/);
    });
    it("aria-current logic marks /performance active", () => {
      assert.equal(isActivePath("/performance", "/performance"), true);
      assert.equal(isActivePath("/performance/x", "/performance"), true);
      assert.equal(isActivePath("/dashboard", "/performance"), false);
    });
  });

  describe("security (UI receives only the DTO)", () => {
    it("rendered HTML contains no raw database fields or ids", () => {
      const a = computePerformanceAnalytics(
        {
          subjects: [],
          attempts: [],
          answers: [],
          saved: [],
          truncated: false,
          historyAttempts: [], historySince: "1970-01-01T00:00:00.000Z", historyTruncated: false,
        },
        { scheme_id: "s", branch_id: "b", semester_id: "sem" },
        NOW
      );
      const h = html(<PerformanceDashboard analytics={{ ...ANALYTICS, computedAt: a.computedAt }} />);
      for (const forbidden of ["user_id", "quiz_id", "quiz_data", "completed_at", "created_at", "semester_id", "scheme_id", NOW.toISOString()]) {
        assert.ok(!h.includes(forbidden), forbidden);
      }
      // Phase 17: catalogue ids may appear inside contextual hrefs, never as visible text.
      const visible = h.replace(/<[^>]+>/g, " ");
      assert.ok(!visible.includes("ds-3"), "module ids not printed as text");
    });
    it("performance components never import a Supabase client or Phase 12A calculators", async () => {
      const { readdir } = await import("node:fs/promises");
      const dir = "src/components/performance";
      for (const f of await readdir(dir)) {
        const src = await readFile(`${dir}/${f}`, "utf8");
        assert.doesNotMatch(src, /supabase|calculateAccuracy|classifyPerformance|generateStudyRecommendations|pickExtreme|aggregateAttempts/, f);
      }
    });
  });

  describe("real data (mock Supabase, real migrations)", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    let mock: ChildProcess;
    let db: Db;
    let userId: string;
    let profile: Database["public"]["Tables"]["profiles"]["Row"];

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const res = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "ui@performance.test", password: "password123", data: { full_name: "UI Tester" } }) });
      const s = (await res.json()) as { access_token: string; user: { id: string } };
      userId = s.user.id;
      db = createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } });
      const { data: sems } = await db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      const sem = sems!.find((x) => x.number === 3)!;
      await db.from("profiles").update({ scheme_id: sem.scheme_id, branch_id: sem.branch_id, semester_id: sem.id, onboarding_completed: true }).eq("id", userId);
      profile = (await db.from("profiles").select("*").eq("id", userId).single()).data!;
      const { data: subs } = await db.from("subjects").select("id").eq("semester_id", sem.id).order("name");
      const { data: mods } = await db.from("modules").select("id").eq("subject_id", subs![0].id).order("number");
      const { data: quiz } = await db.from("quizzes").insert({ user_id: userId, subject_id: subs![0].id, module_id: mods![0].id, difficulty: "easy", question_count: 8, quiz_data: { questions: [] } }).select("id").single();
      await db.from("quiz_attempts").insert({ quiz_id: quiz!.id, user_id: userId, score: 6, total_questions: 8, answers: [], completed_at: new Date().toISOString() });
    });
    after(() => mock?.kill());

    it("onboarded student's real analytics render end-to-end through the dashboard", async () => {
      const r = await getStudentPerformanceAnalytics({ db, user: { id: userId }, profile });
      assert.ok(r.ok);
      const h = html(<PerformanceDashboard analytics={r.analytics} />);
      assert.ok(h.includes("75%"));
      assert.ok(h.includes("Overall Performance"));
      assert.ok(h.includes("Not attempted yet"));
      assert.ok(!h.includes(userId), "user id never rendered");
    });
  });
});
