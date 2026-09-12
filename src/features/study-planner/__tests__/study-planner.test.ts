/**
 * Phase 12C — Study planner.
 * Part 1: pure priority/task/ordering/state tests on Phase 12A DTO fixtures.
 * Part 2: scope/security against the REAL migrations via the mock Supabase.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { ModulePerformance, StudentPerformanceAnalytics, SubjectPerformance } from "@/features/performance/types";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { MAX_PLAN_TASKS, MAX_TASKS_PER_SUBJECT, STALE_ACTIVITY_DAYS } from "../constants";
import { getMyStudyPlan } from "../core";
import { taskHref } from "../links";
import { generateStudyPlan } from "../plan";
import { assessModulePriority, compareModulePriority, rankModules } from "../priorities";
import type { StudyPlannerSource } from "../types";

// ---------------------------------------------------------------- fixtures

const NOW = new Date("2026-09-09T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

type ModOpts = Partial<ModulePerformance> & { n: number; subjectId: string; subjectName: string };
function mod(o: ModOpts): ModulePerformance {
  const { n, subjectId, subjectName, ...rest } = o;
  return {
    moduleId: `${subjectId}-m${n}`,
    moduleName: `Topic ${n}`,
    moduleNumber: n,
    subjectId,
    subjectName,
    attempts: 0,
    completedAttempts: 0,
    questionsAttempted: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    accuracy: null,
    answersGenerated: 0,
    lastActivityAt: null,
    status: "insufficient_data",
    ...rest,
  };
}
/** questions/accuracy → a consistent ModulePerformance fragment (status given explicitly, as 12A would). */
const played = (q: number, acc: number, status: ModulePerformance["status"], at = daysAgo(1)): Partial<ModulePerformance> => ({
  attempts: 1,
  completedAttempts: 1,
  questionsAttempted: q,
  correctAnswers: Math.round((q * acc) / 100),
  incorrectAnswers: q - Math.round((q * acc) / 100),
  accuracy: acc,
  lastActivityAt: at,
  status,
});
function subject(id: string, name: string, modules: ModulePerformance[], status: SubjectPerformance["status"], accuracy: number | null = null): SubjectPerformance {
  const q = modules.reduce((n, m) => n + m.questionsAttempted, 0);
  const c = modules.reduce((n, m) => n + m.correctAnswers, 0);
  return {
    subjectId: id,
    subjectName: name,
    subjectCode: null,
    attempts: modules.reduce((n, m) => n + m.attempts, 0),
    completedAttempts: modules.reduce((n, m) => n + m.completedAttempts, 0),
    questionsAttempted: q,
    correctAnswers: c,
    incorrectAnswers: q - c,
    accuracy,
    answersGenerated: 0,
    lastActivityAt: modules.map((m) => m.lastActivityAt).filter(Boolean).sort().at(-1) ?? null,
    modules,
    status,
  };
}
function analytics(subjects: SubjectPerformance[], o: { attempts?: number; answers?: number; saved?: number } = {}): StudentPerformanceAnalytics {
  const attempts = o.attempts ?? subjects.reduce((n, s) => n + s.attempts, 0);
  return {
    overview: {
      totalQuizAttempts: attempts,
      completedQuizAttempts: attempts,
      totalQuestionsAttempted: subjects.reduce((n, s) => n + s.questionsAttempted, 0),
      totalCorrectAnswers: 0,
      totalIncorrectAnswers: 0,
      overallAccuracy: null,
      answersGenerated: o.answers ?? 0,
      savedAnswers: o.saved ?? 0,
      activeSubjects: subjects.filter((s) => s.attempts > 0).length,
      strongestSubject: null,
      weakestSubject: null,
      lastStudyActivityAt: null,
    },
    subjects,
    strongestSubject: null,
    weakestSubject: null,
    strongestModule: null,
    weakestModule: null,
    activity: { lastActivityAt: null, activityLast7Days: 0, activityLast30Days: 0, answersGeneratedLast7Days: 0, quizzesCompletedLast7Days: 0 },
    recommendations: [],
    computedAt: NOW.toISOString(),
  };
}
const src = (a: StudentPerformanceAnalytics, extra: Partial<StudyPlannerSource> = {}): StudyPlannerSource => ({ analytics: a, importantQuestions: [], resources: [], ...extra });

// Standard mixed fixture: DS has weak m1, average m2, strong m3, unattempted m4; OS strong+stale; Maths tiny sample.
const DS = subject(
  "ds",
  "Data Structures",
  [
    mod({ n: 1, subjectId: "ds", subjectName: "Data Structures", ...played(10, 30, "needs_improvement") }),
    mod({ n: 2, subjectId: "ds", subjectName: "Data Structures", ...played(10, 60, "average") }),
    mod({ n: 3, subjectId: "ds", subjectName: "Data Structures", ...played(10, 90, "strong") }),
    mod({ n: 4, subjectId: "ds", subjectName: "Data Structures" }),
  ],
  "average",
  60
);
const OS = subject("os", "Operating Systems", [mod({ n: 1, subjectId: "os", subjectName: "Operating Systems", ...played(10, 90, "strong", daysAgo(STALE_ACTIVITY_DAYS + 1)) })], "strong", 90);
const MATHS = subject("m", "Maths", [mod({ n: 1, subjectId: "m", subjectName: "Maths", ...played(2, 100, "insufficient_data") })], "insufficient_data");

// ------------------------------------------------------------------ tests

describe("Study planner (Phase 12C)", () => {
  describe("A. priority calculation", () => {
    it("weak module (needs_improvement) → P1 Critical", () => {
      assert.deepEqual(assessModulePriority(DS, DS.modules[0], NOW), { priority: "P1", reason: "weak_performance" });
    });
    it("never attempted → P2 not_attempted; attempted but insufficient → P2 insufficient_data", () => {
      assert.deepEqual(assessModulePriority(DS, DS.modules[3], NOW), { priority: "P2", reason: "not_attempted" });
      assert.deepEqual(assessModulePriority(MATHS, MATHS.modules[0], NOW), { priority: "P2", reason: "insufficient_data" });
    });
    it("strong module is never treated as a weakness: recent → P4, stale → P3", () => {
      assert.deepEqual(assessModulePriority(DS, DS.modules[2], NOW), { priority: "P4", reason: "strong_recent" });
      assert.deepEqual(assessModulePriority(OS, OS.modules[0], NOW), { priority: "P3", reason: "stale" });
    });
    it("average module → P3; strong module inside a weak subject → P2 weak_subject", () => {
      assert.deepEqual(assessModulePriority(DS, DS.modules[1], NOW), { priority: "P3", reason: "average_performance" });
      const weakSubj = { ...DS, status: "needs_improvement" as const };
      assert.deepEqual(assessModulePriority(weakSubj, DS.modules[2], NOW), { priority: "P2", reason: "weak_subject" });
    });
    it("deterministic tie-breaking: priority → accuracy → older activity → subject → module number", () => {
      const a = rankModules([DS, OS, MATHS], [], [], NOW);
      assert.deepEqual(
        a.map((m) => `${m.priority}:${m.moduleId}`),
        ["P1:ds-m1", "P2:ds-m4", "P2:m-m1", "P3:ds-m2", "P3:os-m1", "P4:ds-m3"]
      );
      // same priority + same accuracy + same activity → subject name, then module number
      const x = { ...a[1], subjectName: "B", moduleNumber: 2 };
      const y = { ...a[1], subjectName: "A", moduleNumber: 9 };
      assert.ok(compareModulePriority(y, x) < 0);
      assert.ok(compareModulePriority({ ...x, subjectName: "A", moduleNumber: 1 }, y) < 0);
    });
    it("uses only the analytics' (already scoped) subject tree — foreign IQ/resource ids are ignored", () => {
      const ranked = rankModules([DS], [{ subjectId: "other", moduleId: "other-m1" }], [{ subjectId: "other", moduleId: null }], NOW);
      assert.ok(ranked.every((m) => m.subjectId === "ds" && m.importantQuestions === 0 && m.subjectResources === 0));
    });
  });

  describe("B. task generation", () => {
    it("weak module → practice quiz first, then important questions and resources when available", () => {
      const plan = generateStudyPlan(src(analytics([DS]), { importantQuestions: [{ subjectId: "ds", moduleId: "ds-m1" }], resources: [{ subjectId: "ds", moduleId: null }] }), NOW);
      assert.deepEqual(plan.tasks.slice(0, 3).map((t) => t.type), ["PRACTICE_QUIZ", "REVIEW_IMPORTANT_QUESTIONS", "STUDY_MATERIAL"]);
      assert.ok(plan.tasks.slice(0, 3).every((t) => t.priority === "P1" && t.subjectId === "ds"));
      assert.equal(plan.tasks[0].moduleId, "ds-m1");
      assert.match(plan.tasks[0].reason, /30% over 10 questions/);
      assert.equal(plan.startHere?.id, plan.tasks[0].id);
    });
    it("without important questions/resources the dependent tasks are omitted (safe downgrade)", () => {
      const plan = generateStudyPlan(src(analytics([DS])), NOW);
      assert.ok(!plan.tasks.some((t) => t.type === "REVIEW_IMPORTANT_QUESTIONS" || t.type === "STUDY_MATERIAL"));
    });
    it("saved answers → one REVIEW_SAVED_ANSWERS task placed by priority", () => {
      const plan = generateStudyPlan(src(analytics([DS], { saved: 3 })), NOW);
      const saved = plan.tasks.filter((t) => t.type === "REVIEW_SAVED_ANSWERS");
      assert.equal(saved.length, 1);
      assert.equal(saved[0].priority, "P3");
      assert.equal(saved[0].action, "review_answers");
      const idx = plan.tasks.indexOf(saved[0]);
      assert.ok(plan.tasks.slice(0, idx).every((t) => t.priority <= "P3"));
      assert.ok(plan.tasks.slice(idx + 1).every((t) => t.priority >= "P3"));
      assert.equal(generateStudyPlan(src(analytics([DS])), NOW).tasks.filter((t) => t.type === "REVIEW_SAVED_ANSWERS").length, 0);
    });
    it("important questions on an average module → revision task links to important questions", () => {
      const plan = generateStudyPlan(src(analytics([DS]), { importantQuestions: [{ subjectId: "ds", moduleId: "ds-m2" }] }), NOW);
      const rev = plan.tasks.find((t) => t.type === "REVIEW_MODULE" && t.moduleId === "ds-m2");
      assert.ok(rev);
      assert.equal(rev.action, "view_important_questions");
      assert.ok(!plan.tasks.some((t) => t.type === "PRACTICE_QUIZ" && t.moduleId === "ds-m2"), "no extra quiz when IQ exist");
    });
    it("quiz task appears for unattempted and insufficient-data modules", () => {
      const plan = generateStudyPlan(src(analytics([DS, MATHS])), NOW);
      assert.ok(plan.tasks.some((t) => t.type === "PRACTICE_QUIZ" && t.moduleId === "ds-m4" && t.priority === "P2"));
      assert.ok(plan.tasks.some((t) => t.type === "PRACTICE_QUIZ" && t.moduleId === "m-m1" && /Only 2 questions/.test(t.reason)));
    });
    it("duplicate tasks are prevented (ids unique; STUDY_MATERIAL once per subject)", () => {
      const twoWeak = subject(
        "ds",
        "Data Structures",
        [mod({ n: 1, subjectId: "ds", subjectName: "Data Structures", ...played(10, 20, "needs_improvement") }), mod({ n: 2, subjectId: "ds", subjectName: "Data Structures", ...played(10, 30, "needs_improvement") })],
        "needs_improvement",
        25
      );
      const plan = generateStudyPlan(src(analytics([twoWeak]), { resources: [{ subjectId: null, moduleId: null }] }), NOW);
      const ids = plan.tasks.map((t) => t.id);
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(plan.tasks.filter((t) => t.type === "STUDY_MATERIAL").length, 1);
    });
    it("task limit and per-subject cap are respected", () => {
      const many = Array.from({ length: 6 }, (_, i) =>
        subject(`s${i}`, `Subject ${i}`, Array.from({ length: 5 }, (_, n) => mod({ n: n + 1, subjectId: `s${i}`, subjectName: `Subject ${i}`, ...played(10, 20, "needs_improvement") })), "needs_improvement", 20)
      );
      const plan = generateStudyPlan(src(analytics(many), { importantQuestions: many.map((s) => ({ subjectId: s.subjectId, moduleId: null })) }), NOW);
      assert.equal(MAX_PLAN_TASKS, 10);
      assert.equal(plan.tasks.length, MAX_PLAN_TASKS);
      const perSubject = new Map<string, number>();
      for (const t of plan.tasks) if (t.subjectId) perSubject.set(t.subjectId, (perSubject.get(t.subjectId) ?? 0) + 1);
      assert.ok([...perSubject.values()].every((n) => n <= MAX_TASKS_PER_SUBJECT));
    });
  });

  describe("C. ordering", () => {
    it("identical source data → identical task order, regardless of input array order", () => {
      const s = src(analytics([DS, OS, MATHS], { saved: 1 }), { importantQuestions: [{ subjectId: "ds", moduleId: "ds-m1" }] });
      const a = generateStudyPlan(s, NOW).tasks.map((t) => t.id);
      const shuffled: StudyPlannerSource = { ...s, analytics: { ...s.analytics, subjects: [MATHS, OS, DS] } };
      const b = generateStudyPlan(shuffled, NOW).tasks.map((t) => t.id);
      assert.deepEqual(a, b);
      assert.deepEqual(a, generateStudyPlan(s, NOW).tasks.map((t) => t.id));
      const prios = generateStudyPlan(s, NOW).tasks.map((t) => t.priority);
      assert.deepEqual(prios, [...prios].sort());
    });
    it("tie between two unattempted modules is broken by subject name then module number", () => {
      const b = subject("b", "Beta", [mod({ n: 2, subjectId: "b", subjectName: "Beta" }), mod({ n: 1, subjectId: "b", subjectName: "Beta" })], "insufficient_data");
      const a = subject("a", "Alpha", [mod({ n: 1, subjectId: "a", subjectName: "Alpha" })], "insufficient_data");
      const plan = generateStudyPlan(src(analytics([b, a], { answers: 1 })), NOW);
      assert.deepEqual(plan.tasks.map((t) => t.moduleId), ["a-m1", "b-m1", "b-m2"]);
    });
  });

  describe("D. states", () => {
    it("no activity → no_activity, no tasks, quick revision still offers a quiz", () => {
      const plan = generateStudyPlan(src(analytics([subject("ds", "Data Structures", [mod({ n: 1, subjectId: "ds", subjectName: "Data Structures" })], "insufficient_data")])), NOW);
      assert.equal(plan.tasks.length, 0);
      assert.equal(plan.summary.state, "no_activity");
      assert.equal(plan.startHere, null);
      assert.deepEqual(plan.quickRevision.map((q) => q.id), ["quiz"]);
    });
    it("partial activity → unattempted modules are prioritised right after weak ones", () => {
      const plan = generateStudyPlan(src(analytics([DS])), NOW);
      assert.equal(plan.summary.state, "partial");
      assert.equal(plan.summary.modulesNotAttempted, 1);
      assert.equal(plan.summary.modulesNeedingImprovement, 1);
      assert.equal(plan.tasks[0].moduleId, "ds-m1");
      assert.equal(plan.tasks[1].moduleId, "ds-m4");
    });
    it("strong performance → maintenance framing, no invented weakness, saved answers at P4", () => {
      const strong = subject("os", "Operating Systems", [mod({ n: 1, subjectId: "os", subjectName: "Operating Systems", ...played(10, 90, "strong") })], "strong", 90);
      const plan = generateStudyPlan(src(analytics([strong, { ...OS, subjectId: "os2", subjectName: "OS2" }], { saved: 2 }), { importantQuestions: [{ subjectId: "os", moduleId: "os-m1" }] }), NOW);
      assert.equal(plan.summary.state, "strong");
      assert.ok(plan.tasks.every((t) => t.priority === "P3" || t.priority === "P4"));
      assert.equal(plan.tasks.find((t) => t.type === "REVIEW_SAVED_ANSWERS")?.priority, "P4");
      assert.ok(plan.quickRevision.some((q) => q.id === "important_questions"));
    });
    it("activity but no actionable task → no_tasks", () => {
      const strong = subject("os", "Operating Systems", [mod({ n: 1, subjectId: "os", subjectName: "Operating Systems", ...played(10, 90, "strong") })], "strong", 90);
      const plan = generateStudyPlan(src(analytics([strong])), NOW);
      assert.equal(plan.summary.state, "no_tasks");
      assert.equal(plan.tasks.length, 0);
      assert.equal(plan.startHere, null);
    });
  });

  describe("F. links", () => {
    it("CTAs use existing routes only", () => {
      // Phase 17: task subject/module travel with the CTA; each destination validates them.
      assert.equal(taskHref("practice_quiz", "ds", "ds-1"), "/quiz?subject=ds&module=ds-1");
      assert.equal(taskHref("practice_quiz", "ds"), "/quiz?subject=ds");
      assert.equal(taskHref("practice_quiz", null), "/quiz");
      assert.equal(taskHref("view_important_questions", "ds", "ds-2"), "/important-questions?subject=ds&module=ds-2");
      assert.equal(taskHref("review_answers", null), "/answers?saved=true");
      assert.equal(taskHref("explore_subject", "ds"), "/student-corner?subject=ds");
      assert.equal(taskHref("explore_subject", null), "/student-corner");
    });
  });

  describe("E. scope / security (real migrations, mock Supabase)", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    type Profile = Database["public"]["Tables"]["profiles"]["Row"];
    let mock: ChildProcess;
    let alice: { id: string; db: Db; profile: Profile };
    let bob: { id: string; db: Db; profile: Profile };
    let carol: { id: string; db: Db; profile: Profile };
    let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
    let subjA: string;
    let modA1: string;

    async function signUp(email: string) {
      const res = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", data: { full_name: "T " + email } }) });
      const s = (await res.json()) as { access_token: string; user: { id: string } };
      return { id: s.user.id, db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } }) };
    }
    async function onboard(u: { id: string; db: Db }, sem: typeof sem3) {
      await u.db.from("profiles").update({ scheme_id: sem.scheme_id, branch_id: sem.branch_id, semester_id: sem.id, onboarding_completed: true }).eq("id", u.id);
      const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
      return { ...u, profile: data! };
    }

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@planner.test");
      const b = await signUp("bob@planner.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      alice = await onboard(a, sem3);
      bob = await onboard(b, sem3);
      const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).order("name");
      subjA = subs![0].id;
      const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subjA).order("number");
      modA1 = mods![0].id;
      // alice: weak completed attempt on modA1
      const { data: quiz } = await alice.db.from("quizzes").insert({ user_id: alice.id, subject_id: subjA, module_id: modA1, difficulty: "medium", question_count: 10, quiz_data: { questions: [] } }).select("id").single();
      await alice.db.from("quiz_attempts").insert({ quiz_id: quiz!.id, user_id: alice.id, score: 2, total_questions: 10, answers: [], completed_at: new Date().toISOString() });
      // one published important question in alice's scope (admin-only insert via the test SQL hook)
      const r = await fetch(`${SB}/__test/sql`, {
        method: "POST",
        body: JSON.stringify({
          sql: `insert into public.important_questions (scheme_id, branch_id, semester_id, subject_id, module_id, question, marks, priority, source_type, publication_status)
                values ($1, $2, $3, $4, $5, 'Explain the concept in detail.', 10, 'very_important', 'admin_manual', 'published')`,
          params: [sem3.scheme_id, sem3.branch_id, sem3.id, subjA, modA1],
        }),
      });
      assert.equal(r.status, 200, await r.text());
      // carol: same branch, different semester → must see neither alice's data nor semester-3 questions
      const other = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id)!;
      carol = await onboard(await signUp("carol@planner.test"), other);
    });
    after(() => mock?.kill());

    it("plan is built from the student's own data and current-semester questions only", async () => {
      const r = await getMyStudyPlan({ db: alice.db, user: { id: alice.id }, profile: alice.profile, now: NOW });
      assert.ok(r.ok);
      assert.equal(r.degraded, false);
      const p = r.plan;
      assert.notEqual(p.summary.state, "no_activity");
      assert.equal(p.tasks[0].type, "PRACTICE_QUIZ");
      assert.equal(p.tasks[0].moduleId, modA1);
      assert.equal(p.tasks[0].priority, "P1");
      assert.ok(p.tasks.some((t) => t.type === "REVIEW_IMPORTANT_QUESTIONS" && t.moduleId === modA1));
      const iq = p.quickRevision.find((q) => q.id === "important_questions");
      assert.equal(iq?.count, 1, "the other semester's question is not counted");
      const { data: expectedSubjects } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id);
      assert.ok(new Set(p.tasks.map((t) => t.subjectId).filter(Boolean)).size <= expectedSubjects!.length);
    });
    it("another student in the same semester gets their own plan (no leakage of alice's attempt)", async () => {
      const r = await getMyStudyPlan({ db: bob.db, user: { id: bob.id }, profile: bob.profile, now: NOW });
      assert.ok(r.ok);
      assert.equal(r.plan.summary.state, "no_activity");
      assert.equal(r.plan.tasks.length, 0);
    });
    it("forged user id in the context yields nothing of the other student", async () => {
      const r = await getMyStudyPlan({ db: bob.db, user: { id: alice.id }, profile: bob.profile, now: NOW });
      assert.ok(r.ok);
      assert.equal(r.plan.summary.state, "no_activity");
    });
    it("a student in another semester sees no semester-3 questions or subjects (profile-derived scope)", async () => {
      const r = await getMyStudyPlan({ db: carol.db, user: { id: carol.id }, profile: carol.profile, now: NOW });
      assert.ok(r.ok);
      assert.equal(r.plan.quickRevision.find((q) => q.id === "important_questions"), undefined);
      assert.equal(r.plan.tasks.length, 0);
      // even if alice's profile scope were forged onto carol's session, RLS/user filter keep alice's attempts out
      const forged = await getMyStudyPlan({ db: carol.db, user: { id: carol.id }, profile: alice.profile, now: NOW });
      assert.ok(forged.ok);
      assert.equal(forged.plan.summary.state, "no_activity");
    });
    it("anonymous client fails safely with ok:false and no detail", async () => {
      const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
      const r = await getMyStudyPlan({ db: anon, user: { id: alice.id }, profile: alice.profile, now: NOW });
      assert.equal(r.ok, false);
      if (!r.ok) assert.doesNotMatch(r.message, /permission|denied|relation/i);
    });
  });
});
