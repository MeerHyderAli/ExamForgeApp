/**
 * Phase 14 — Exam preparation workspace: pure orchestration tests + scope /
 * URL-validation tests against the REAL migrations via the mock Supabase.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import {
  createClient as createSupabase,
  type SupabaseClient,
} from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import {
  setPublicationStatusForAdmin,
  uploadDocumentForAdmin,
  type AdminContext,
} from "@/features/admin/core";
import type {
  ModulePerformance,
  StudentPerformanceAnalytics,
  SubjectPerformance,
} from "@/features/performance/types";
import type { StudyPlan, StudyPlanTask } from "@/features/study-planner/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { StudentSafeDocument } from "@/types/document";

import { getExamPrepWorkspace } from "../core";
import { answersHref, examPrepHref, studentCornerHref } from "../links";
import { moduleLabel, resolveSelection, toSubjectOptions } from "../selection";
import type { ExamPrepSubjectOption } from "../types";
import {
  buildWorkspace,
  chooseNextStep,
  groupResources,
  selectPerformance,
  summarizeImportantQuestions,
  type ExamPrepSource,
} from "../workspace";

// ---------------------------------------------------------------- fixtures

const NOW = new Date("2026-09-09T12:00:00Z");
const U = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DS = U(1),
  OS = U(2),
  DS_M1 = U(11),
  DS_M2 = U(12),
  OS_M1 = U(21),
  FOREIGN = U(99);

const SUBJECTS: ExamPrepSubjectOption[] = [
  {
    id: DS,
    name: "Data Structures",
    code: "BCS304",
    modules: [
      { id: DS_M1, name: "Arrays", number: 1 },
      { id: DS_M2, name: "Trees", number: 2 },
    ],
  },
  {
    id: OS,
    name: "Operating Systems",
    code: "BCS303",
    modules: [{ id: OS_M1, name: "Processes", number: 1 }],
  },
];
const selDS = resolveSelection({ subject: DS }, SUBJECTS);
const selDSM2 = resolveSelection({ subject: DS, module: DS_M2 }, SUBJECTS);
const selNone = resolveSelection({}, SUBJECTS);

let seq = 0;
function doc(
  o: Partial<StudentSafeDocument> & { subject_id: string | null },
): StudentSafeDocument {
  seq++;
  return {
    id: U(1000 + seq),
    title: `Doc ${seq}`,
    description: null,
    document_type: "pyq",
    source_type: "unknown",
    source_name: null,
    exam_year: null,
    exam_session: null,
    module_id: null,
    scheme_id: "s",
    branch_id: "b",
    semester_id: "sem",
    mime_type: "application/pdf",
    file_size: 10,
    created_at: new Date(NOW.getTime() - seq * 60_000).toISOString(),
    updated_at: NOW.toISOString(),
    ...o,
  } as StudentSafeDocument;
}
function mod(
  subjectId: string,
  subjectName: string,
  id: string,
  n: number,
  o: Partial<ModulePerformance> = {},
): ModulePerformance {
  return {
    moduleId: id,
    moduleName: `M${n}`,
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
    ...o,
  };
}
function subj(
  id: string,
  name: string,
  modules: ModulePerformance[],
  o: Partial<SubjectPerformance> = {},
): SubjectPerformance {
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
    accuracy: q ? Math.round((c / q) * 1000) / 10 : null,
    answersGenerated: 0,
    lastActivityAt: null,
    modules,
    status: "insufficient_data",
    ...o,
  };
}
function analytics(
  subjects: SubjectPerformance[],
  saved = 0,
): StudentPerformanceAnalytics {
  const attempts = subjects.reduce((n, s) => n + s.attempts, 0);
  return {
    overview: {
      totalQuizAttempts: attempts,
      completedQuizAttempts: attempts,
      totalQuestionsAttempted: subjects.reduce(
        (n, s) => n + s.questionsAttempted,
        0,
      ),
      totalCorrectAnswers: 0,
      totalIncorrectAnswers: 0,
      overallAccuracy: null,
      answersGenerated: 0,
      savedAnswers: saved,
      activeSubjects: 0,
      strongestSubject: null,
      weakestSubject: null,
      lastStudyActivityAt: null,
    },
    subjects,
    strongestSubject: null,
    weakestSubject: null,
    strongestModule: null,
    weakestModule: null,
    activity: {
      lastActivityAt: null,
      activityLast7Days: 0,
      activityLast30Days: 0,
      answersGeneratedLast7Days: 0,
      quizzesCompletedLast7Days: 0,
    },
    recommendations: [],
    computedAt: NOW.toISOString(),
  };
}
const WEAK_DS = subj(
  DS,
  "Data Structures",
  [
    mod(DS, "Data Structures", DS_M1, 1),
    mod(DS, "Data Structures", DS_M2, 2, {
      attempts: 1,
      completedAttempts: 1,
      questionsAttempted: 10,
      correctAnswers: 3,
      incorrectAnswers: 7,
      accuracy: 30,
      status: "needs_improvement",
      lastActivityAt: NOW.toISOString(),
    }),
  ],
  { status: "needs_improvement" },
);
const task = (
  o: Partial<StudyPlanTask> & Pick<StudyPlanTask, "id" | "title" | "action">,
): StudyPlanTask => ({
  type: "PRACTICE_QUIZ",
  priority: "P1",
  reason: "r",
  subjectId: DS,
  subjectName: "Data Structures",
  moduleId: DS_M2,
  moduleName: "Trees",
  moduleNumber: 2,
  effort: "medium",
  ...o,
});
const plan = (tasks: StudyPlanTask[]): StudyPlan => ({
  summary: {
    state: "partial",
    totalTasks: tasks.length,
    byPriority: { P1: 0, P2: 0, P3: 0, P4: 0 },
    modulesNotAttempted: 0,
    modulesNeedingImprovement: 0,
  },
  startHere: tasks[0] ?? null,
  tasks,
  quickRevision: [],
  generatedAt: NOW.toISOString(),
});
const source = (o: Partial<ExamPrepSource> = {}): ExamPrepSource => ({
  subjects: SUBJECTS,
  selection: selDS,
  resources: [],
  resourcesTruncated: false,
  importantQuestions: [],
  importantQuestionsTruncated: false,
  analytics: null,
  trend: null,
  plan: null,
  now: NOW,
  ...o,
});

describe("Exam prep workspace (Phase 14)", () => {
  describe("A/B. subject options & URL validation", () => {
    it("inactive subjects are dropped; modules sorted by number", () => {
      const opts = toSubjectOptions([
        {
          id: DS,
          name: "DS",
          code: null,
          credits: null,
          is_active: true,
          scheme_id: "s",
          branch_id: "b",
          semester_id: "sem",
          created_at: "",
          modules: [
            {
              id: DS_M2,
              subject_id: DS,
              number: 2,
              name: "Trees",
              is_active: true,
              created_at: "",
            },
            {
              id: DS_M1,
              subject_id: DS,
              number: 1,
              name: "Arrays",
              is_active: true,
              created_at: "",
            },
          ],
        },
        {
          id: OS,
          name: "OS",
          code: null,
          credits: null,
          is_active: false,
          scheme_id: "s",
          branch_id: "b",
          semester_id: "sem",
          created_at: "",
          modules: [],
        },
      ]);
      assert.deepEqual(
        opts.map((s) => s.id),
        [DS],
      );
      assert.deepEqual(
        opts[0].modules.map((m) => m.number),
        [1, 2],
      );
    });
    it("valid subject / subject+module", () => {
      assert.equal(selDS.subject?.id, DS);
      assert.equal(selDS.module, null);
      assert.equal(selDSM2.module?.id, DS_M2);
      assert.equal(moduleLabel(selDSM2.module), "Module 2 — Trees");
      assert.equal(moduleLabel(null), "All Modules");
    });
    it("invalid subject → no selection; invalid / foreign / other-subject module → subject only", () => {
      assert.deepEqual(resolveSelection({ subject: FOREIGN }, SUBJECTS), {
        subject: null,
        module: null,
      });
      assert.deepEqual(
        resolveSelection({ subject: "not-a-uuid' OR 1=1" }, SUBJECTS),
        { subject: null, module: null },
      );
      assert.equal(
        resolveSelection({ subject: DS, module: FOREIGN }, SUBJECTS).module,
        null,
      );
      assert.equal(
        resolveSelection({ subject: DS, module: OS_M1 }, SUBJECTS).module,
        null,
        "module of another subject",
      );
      assert.equal(
        resolveSelection({ subject: DS, module: "zzz" }, SUBJECTS).module,
        null,
      );
      assert.equal(
        resolveSelection({ module: DS_M1 }, SUBJECTS).subject,
        null,
        "module without subject is ignored",
      );
      assert.equal(
        resolveSelection({ subject: [DS, OS] }, SUBJECTS).subject?.id,
        DS,
        "array param collapses to first",
      );
    });
  });

  describe("E. resources", () => {
    const semWide = doc({ subject_id: null, document_type: "syllabus" });
    const dsPyq = doc({ subject_id: DS, document_type: "pyq" });
    const dsM2 = doc({
      subject_id: DS,
      module_id: DS_M2,
      document_type: "important_questions",
    });
    const dsM1 = doc({
      subject_id: DS,
      module_id: DS_M1,
      document_type: "pyq",
    });
    const osDoc = doc({ subject_id: OS, document_type: "pyq" });
    const ALL = [osDoc, dsM1, dsM2, dsPyq, semWide];
    it("subject view: subject docs (incl. its modules) + general; other subjects excluded", () => {
      const r = groupResources(ALL, selDS, false);
      assert.deepEqual(
        r.scoped.map((d) => d.id),
        [dsPyq.id, dsM2.id, dsM1.id],
        "newest first, deterministic",
      );
      assert.deepEqual(
        r.general.map((d) => d.id),
        [semWide.id],
      );
      assert.equal(r.subjectWide.length, 0);
      assert.equal(r.pyqCount, 2);
      assert.ok(!r.scoped.some((d) => d.id === osDoc.id));
    });
    it("module view: module docs, rest of subject separately, general kept; no duplicates", () => {
      const r = groupResources(ALL, selDSM2, false);
      assert.deepEqual(
        r.scoped.map((d) => d.id),
        [dsM2.id],
      );
      assert.deepEqual(
        r.subjectWide.map((d) => d.id),
        [dsPyq.id, dsM1.id],
      );
      assert.deepEqual(
        r.general.map((d) => d.id),
        [semWide.id],
      );
      const ids = [...r.scoped, ...r.subjectWide, ...r.general].map(
        (d) => d.id,
      );
      assert.equal(new Set(ids).size, ids.length);
    });
    it("no selection: only general; failed read → available:false; truncated flag carried", () => {
      assert.equal(groupResources(ALL, selNone, false).scoped.length, 0);
      assert.equal(groupResources(null, selDS, false).available, false);
      assert.equal(groupResources(ALL, selDS, true).truncated, true);
    });
    it("deterministic ordering regardless of input order", () => {
      const a = groupResources(ALL, selDSM2, false);
      const b = groupResources([...ALL].reverse(), selDSM2, false);
      assert.deepEqual(a, b);
    });
  });

  describe("C/D. important questions, performance, next step", () => {
    const IQ = [
      { subjectId: DS, moduleId: DS_M1 },
      { subjectId: DS, moduleId: DS_M2 },
      { subjectId: DS, moduleId: DS_M2 },
      { subjectId: OS, moduleId: null },
    ];
    it("counts come from the loaded list; unknown when capped or failed; href carries the validated selection (Phase 17)", () => {
      assert.equal(summarizeImportantQuestions(IQ, selDS, false).count, 3);
      assert.equal(summarizeImportantQuestions(IQ, selDSM2, false).count, 2);
      assert.equal(summarizeImportantQuestions(IQ, selNone, false).count, 4);
      assert.equal(summarizeImportantQuestions(IQ, selDS, true).count, null);
      assert.equal(
        summarizeImportantQuestions(null, selDS, false).available,
        false,
      );
      assert.equal(
        summarizeImportantQuestions(IQ, selDSM2, false).href,
        `/important-questions?subject=${DS}&module=${DS_M2}`,
      );
      assert.equal(summarizeImportantQuestions(IQ, selDSM2, false).filteredByModule, true);
      assert.equal(summarizeImportantQuestions(IQ, selDS, false).href, `/important-questions?subject=${DS}`);
      assert.equal(summarizeImportantQuestions(IQ, selNone, false).href, "/important-questions");
    });
    it("performance is picked from the existing analytics DTO (not recomputed)", () => {
      const a = analytics([WEAK_DS]);
      const p = selectPerformance(
        source({ analytics: a, selection: selDSM2, importantQuestions: IQ }),
      );
      assert.equal(p.module?.accuracy, 30);
      assert.equal(p.module?.status, "needs_improvement");
      assert.equal(p.subject, a.subjects[0]);
      assert.equal(p.priority, "P1", "planner priority via rankModules");
      assert.equal(p.hasActivity, true);
      const none = selectPerformance(
        source({
          analytics: a,
          selection: resolveSelection({ subject: DS, module: DS_M1 }, SUBJECTS),
        }),
      );
      assert.equal(none.module?.questionsAttempted, 0);
      assert.equal(none.hasActivity, false);
      assert.equal(
        selectPerformance(source({ analytics: null })).available,
        false,
      );
    });
    it("overview uses module counts when a module is selected, subject counts otherwise", () => {
      const a = analytics([WEAK_DS]);
      const w = buildWorkspace(source({ analytics: a, selection: selDSM2 }));
      assert.equal(w.overview?.accuracy, 30);
      assert.equal(w.overview?.moduleLabel, "Module 2 — Trees");
      const ws = buildWorkspace(source({ analytics: a, selection: selDS }));
      assert.equal(ws.overview?.questionsAttempted, 10);
      assert.equal(ws.overview?.moduleLabel, "All Modules");
      assert.equal(
        buildWorkspace(source({ selection: selNone })).overview,
        null,
      );
    });
    it("next step 1: planner task matching module, then subject; global start-here when nothing selected", () => {
      const tasks = [
        task({
          id: "t-os",
          title: "OS task",
          action: "practice_quiz",
          subjectId: OS,
          moduleId: OS_M1,
        }),
        task({
          id: "t-ds-m1",
          title: "DS m1",
          action: "view_important_questions",
          moduleId: DS_M1,
        }),
        task({ id: "t-ds-m2", title: "DS m2", action: "practice_quiz" }),
      ];
      const p = plan(tasks);
      const res = groupResources([], selDS, false);
      const iq = summarizeImportantQuestions(IQ, selDS, false);
      const perf = selectPerformance(
        source({ analytics: analytics([WEAK_DS]) }),
      );
      assert.equal(
        chooseNextStep(source({ plan: p, selection: selDSM2 }), res, iq, perf)
          .title,
        "DS m2",
      );
      assert.equal(
        chooseNextStep(source({ plan: p, selection: selDS }), res, iq, perf)
          .title,
        "DS m1",
        "first plan task of the subject",
      );
      const g = chooseNextStep(
        source({ plan: p, selection: selNone }),
        res,
        iq,
        perf,
      );
      assert.equal(g.title, "OS task");
      assert.equal(g.source, "planner");
      assert.match(g.href, /^\/quiz\?subject=/, "planner task CTA carries its own subject/module (Phase 17)");
    });
    it("next step 2–6 in order: weakness → important questions → material → quiz → explore", () => {
      const weak = selectPerformance(
        source({ analytics: analytics([WEAK_DS]), selection: selDSM2 }),
      );
      const s2 = chooseNextStep(
        source({ selection: selDSM2 }),
        groupResources([], selDSM2, false),
        summarizeImportantQuestions(IQ, selDSM2, false),
        weak,
      );
      assert.equal(s2.source, "module_weakness");
      assert.match(s2.reason, /30% over 10 questions/);
      const noPerf = selectPerformance(source({ analytics: null }));
      const s3 = chooseNextStep(
        source({ selection: selDSM2 }),
        groupResources([], selDSM2, false),
        summarizeImportantQuestions(IQ, selDSM2, false),
        noPerf,
      );
      assert.equal(s3.source, "important_questions");
      assert.equal(s3.href, `/important-questions?subject=${DS}&module=${DS_M2}`);
      const s4 = chooseNextStep(
        source({ selection: selDSM2 }),
        groupResources(
          [doc({ subject_id: DS, module_id: DS_M2 })],
          selDSM2,
          false,
        ),
        summarizeImportantQuestions([], selDSM2, false),
        noPerf,
      );
      assert.equal(s4.source, "study_material");
      assert.equal(s4.href, `/student-corner?subject=${DS}&module=${DS_M2}`);
      const s5 = chooseNextStep(
        source({ selection: selDS }),
        groupResources([], selDS, false),
        summarizeImportantQuestions([], selDS, false),
        noPerf,
      );
      assert.equal(s5.source, "quiz");
      const s6 = chooseNextStep(
        source({ selection: selNone }),
        groupResources([], selNone, false),
        summarizeImportantQuestions([], selNone, false),
        noPerf,
      );
      assert.equal(s6.source, "explore");
      assert.equal(s6.href, "/student-corner");
    });
    it("empty subject list, no important questions, no performance, saved answers unavailable → graceful DTO", () => {
      const w = buildWorkspace(
        source({
          subjects: [],
          selection: selNone,
          importantQuestions: null,
          resources: null,
          analytics: null,
        }),
      );
      assert.equal(w.subjects.length, 0);
      assert.deepEqual(w.degraded, [
        "resources",
        "importantQuestions",
        "performance",
      ]);
      assert.equal(w.savedAnswers.count, null);
      assert.equal(w.performance.available, false);
      const w2 = buildWorkspace(source({ analytics: analytics([WEAK_DS], 3) }));
      assert.equal(w2.savedAnswers.count, 3);
      assert.match(w2.savedAnswers.href, /^\/answers\?saved=true/);
    });
  });

  describe("F. CTA generation", () => {
    it("links only carry parameters the destinations validate", () => {
      const w = buildWorkspace(source({ selection: selDSM2 }));
      const by = Object.fromEntries(w.quickActions.map((a) => [a.id, a.href]));
      assert.equal(
        by.student_corner,
        `/student-corner?subject=${DS}&module=${DS_M2}`,
      );
      assert.equal(by.answers, `/answers?subject=${DS}&module=${DS_M2}`);
      // Phase 17: every destination that validates subject/module receives them; /performance has no academic context.
      assert.equal(by.saved_answers, `/answers?saved=true&subject=${DS}&module=${DS_M2}`);
      assert.equal(by.important_questions, `/important-questions?subject=${DS}&module=${DS_M2}`);
      assert.equal(by.quiz, `/quiz?subject=${DS}&module=${DS_M2}`);
      assert.equal(by.performance, "/performance");
      assert.equal(by.study_plan, `/study-plan?subject=${DS}&module=${DS_M2}`);
      const none = Object.fromEntries(buildWorkspace(source({ selection: selNone })).quickActions.map((a) => [a.id, a.href]));
      assert.deepEqual([none.quiz, none.important_questions, none.study_plan, none.saved_answers], ["/quiz", "/important-questions", "/study-plan", "/answers?saved=true"]);
      assert.equal(
        examPrepHref(DS, DS_M2),
        `/exam-prep?subject=${DS}&module=${DS_M2}`,
      );
      assert.equal(
        examPrepHref(null, DS_M2),
        "/exam-prep",
        "module without subject is never emitted",
      );
      assert.equal(studentCornerHref(), "/student-corner");
      assert.equal(answersHref(DS), `/answers?subject=${DS}`);
    });
    it("G. determinism: same input → identical workspace", () => {
      const s = source({
        analytics: analytics([WEAK_DS], 1),
        plan: plan([task({ id: "x", title: "X", action: "practice_quiz" })]),
        resources: [doc({ subject_id: DS }), doc({ subject_id: null })],
        importantQuestions: [{ subjectId: DS, moduleId: DS_M2 }],
        selection: selDSM2,
      });
      assert.deepEqual(
        buildWorkspace(s),
        buildWorkspace({ ...s, resources: [...s.resources!].reverse() }),
      );
    });
  });

  describe("A/B/E. scope against real migrations", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    type Profile = Database["public"]["Tables"]["profiles"]["Row"];
    type User = { id: string; db: Db; profile: Profile };
    type Sem = {
      id: string;
      scheme_id: string;
      branch_id: string;
      number: number;
    };
    let mock: ChildProcess;
    let alice: User, carol: User, admin: { id: string; db: Db };
    let sem3: Sem, other: Sem;
    let subjA: string,
      subjB: string,
      modA1: string,
      modA2: string,
      otherSubj: string;
    let docSubjA: string, docModA1: string, docSem: string, docOther: string;

    async function signUp(email: string) {
      const res = await fetch(`${SB}/auth/v1/signup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password: "password123",
          data: { full_name: "T" },
        }),
      });
      const s = (await res.json()) as {
        access_token: string;
        user: { id: string };
      };
      return {
        id: s.user.id,
        db: createSupabase<Database>(SB, "anon", {
          auth: { persistSession: false },
          global: { headers: { authorization: `Bearer ${s.access_token}` } },
        }),
      };
    }
    async function onboard(u: { id: string; db: Db }, sem: Sem): Promise<User> {
      await u.db
        .from("profiles")
        .update({
          scheme_id: sem.scheme_id,
          branch_id: sem.branch_id,
          semester_id: sem.id,
          onboarding_completed: true,
        })
        .eq("id", u.id);
      const { data } = await u.db
        .from("profiles")
        .select("*")
        .eq("id", u.id)
        .single();
      return { ...u, profile: data! };
    }
    const storage: DocumentStorage = {
      provider: "r2",
      async uploadDocument({ key }) {
        return { key };
      },
      async downloadDocument() {
        return null;
      },
      async deleteDocument() {},
      async getDocumentUrl(key) {
        return `mem://${key}`;
      },
    };
    const ws = (u: User, params: Record<string, string | undefined> = {}) =>
      getExamPrepWorkspace(
        { db: u.db, user: { id: u.id }, profile: u.profile, now: NOW },
        params,
      );

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], {
        stdio: ["ignore", "pipe", "inherit"],
      });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on(
          "data",
          (d: Buffer) => d.toString().includes("mock supabase on") && resolve(),
        );
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(
          () => reject(new Error("mock supabase did not start")),
          20_000,
        );
      });
      const a = await signUp("alice@examprep.test");
      admin = await signUp("admin@examprep.test");
      await fetch(`${SB}/__test/set-role`, {
        method: "POST",
        body: JSON.stringify({ userId: admin.id, role: "admin" }),
      });
      const { data: sems } = await a.db
        .from("semesters")
        .select("id, scheme_id, branch_id, number")
        .order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      other = sems!.find(
        (s) =>
          s.number !== 3 &&
          s.scheme_id === sem3.scheme_id &&
          s.branch_id === sem3.branch_id,
      )!;
      alice = await onboard(a, sem3);
      carol = await onboard(await signUp("carol@examprep.test"), other);
      const { data: subs } = await alice.db
        .from("subjects")
        .select("id")
        .eq("semester_id", sem3.id)
        .order("name");
      subjA = subs![0].id;
      subjB = subs![1].id;
      const { data: mods } = await alice.db
        .from("modules")
        .select("id")
        .eq("subject_id", subjA)
        .order("number");
      modA1 = mods![0].id;
      modA2 = mods![1].id;
      // other-semester subject (seed covers only semester 3)
      const seeded = await fetch(`${SB}/__test/sql`, {
        method: "POST",
        body: JSON.stringify({
          sql: `insert into public.subjects (scheme_id, branch_id, semester_id, code, name) values ($1, $2, $3, 'TST402', 'Other Semester Subject') returning id`,
          params: [other.scheme_id, other.branch_id, other.id],
        }),
      });
      otherSubj = ((await seeded.json()) as { id: string }[])[0].id;
      // published documents: subject A, module A1, semester-wide, other semester; one draft in A
      const actx: AdminContext = {
        user: { id: admin.id },
        db: admin.db,
        storage,
      };
      const up = async (fields: Record<string, unknown>, label: string) => {
        const r = await uploadDocumentForAdmin(actx, fields, {
          name: `${label}.pdf`,
          type: "application/pdf",
          bytes: new TextEncoder().encode(
            `%PDF-1.7\n% examprep ${label}\n%%EOF`,
          ),
        });
        assert.equal(r.ok, true, JSON.stringify(r));
        return (r as { ok: true; document: { id: string } }).document.id;
      };
      const base = {
        schemeId: sem3.scheme_id,
        branchId: sem3.branch_id,
        semesterId: sem3.id,
      };
      docSubjA = await up(
        {
          ...base,
          documentType: "pyq",
          subjectId: subjA,
          title: "Subject A PYQ",
          examYear: 2025,
          examSession: "jan",
        },
        "subjA",
      );
      docModA1 = await up(
        {
          ...base,
          documentType: "important_questions",
          subjectId: subjA,
          moduleId: modA1,
          title: "Module A1 sheet",
        },
        "modA1",
      );
      docSem = await up(
        { ...base, documentType: "syllabus", title: "Semester 3 syllabus" },
        "sem",
      );
      docOther = await up(
        {
          schemeId: other.scheme_id,
          branchId: other.branch_id,
          semesterId: other.id,
          documentType: "syllabus",
          title: "Other semester syllabus",
        },
        "other",
      );
      const draft = await up(
        { ...base, documentType: "pyq", subjectId: subjA, title: "Draft PYQ" },
        "draft",
      );
      for (const id of [docSubjA, docModA1, docSem, docOther])
        assert.equal(
          (
            await setPublicationStatusForAdmin(actx, {
              documentId: id,
              status: "published",
            })
          ).ok,
          true,
        );
      void draft;
      // published important question in A/modA1; alice: weak quiz on modA1, one saved answer
      await fetch(`${SB}/__test/sql`, {
        method: "POST",
        body: JSON.stringify({
          sql: `insert into public.important_questions (scheme_id, branch_id, semester_id, subject_id, module_id, question, marks, priority, source_type, publication_status) values ($1, $2, $3, $4, $5, 'Explain arrays.', 10, 'very_important', 'admin_manual', 'published')`,
          params: [sem3.scheme_id, sem3.branch_id, sem3.id, subjA, modA1],
        }),
      });
      const { data: quiz } = await alice.db
        .from("quizzes")
        .insert({
          user_id: alice.id,
          subject_id: subjA,
          module_id: modA1,
          difficulty: "medium",
          question_count: 10,
          quiz_data: { questions: [] },
        })
        .select("id")
        .single();
      await alice.db
        .from("quiz_attempts")
        .insert({
          quiz_id: quiz!.id,
          user_id: alice.id,
          score: 2,
          total_questions: 10,
          answers: [],
          created_at: NOW.toISOString(),
          completed_at: NOW.toISOString(),
        });
    });
    after(() => mock?.kill());

    it("subjects: only the student's semester; modules attached; other semester's subject absent", async () => {
      const r = await ws(alice);
      assert.ok(r.ok);
      const ids = r.workspace.subjects.map((s) => s.id);
      assert.ok(ids.includes(subjA) && ids.includes(subjB));
      assert.ok(!ids.includes(otherSubj));
      assert.ok(
        r.workspace.subjects.find((s) => s.id === subjA)!.modules.length >= 2,
      );
      assert.equal(r.workspace.selection.subject, null);
      assert.equal(
        r.workspace.nextStep.source,
        "planner",
        "alice has a weak attempt → planner start-here",
      );
    });
    it("valid subject: subject + semester-wide resources, module resources included, other semester & drafts absent", async () => {
      const r = await ws(alice, { subject: subjA });
      assert.ok(r.ok);
      const w = r.workspace;
      assert.equal(w.selection.subject?.id, subjA);
      assert.deepEqual(
        w.resources.scoped.map((d) => d.id).sort(),
        [docSubjA, docModA1].sort(),
      );
      assert.deepEqual(
        w.resources.general.map((d) => d.id),
        [docSem],
      );
      const all = [
        ...w.resources.scoped,
        ...w.resources.general,
        ...w.resources.subjectWide,
      ];
      assert.ok(!all.some((d) => d.id === docOther));
      assert.ok(!all.some((d) => d.title === "Draft PYQ"));
      assert.ok(
        !JSON.stringify(w).includes("documents/"),
        "no storage key in the DTO",
      );
      assert.ok(!JSON.stringify(w).includes(alice.id), "no user id in the DTO");
      assert.equal(w.importantQuestions.count, 1);
      assert.equal(w.performance.subject?.questionsAttempted, 10);
      assert.equal(w.performance.subject?.status, "needs_improvement");
      assert.equal(w.overview?.priority, "P1");
      assert.equal(w.degraded.length, 0);
    });
    it("valid subject + module: module resources first, rest of subject separate, IQ count for the module", async () => {
      const r = await ws(alice, { subject: subjA, module: modA1 });
      assert.ok(r.ok);
      const w = r.workspace;
      assert.equal(w.selection.module?.id, modA1);
      assert.deepEqual(
        w.resources.scoped.map((d) => d.id),
        [docModA1],
      );
      assert.deepEqual(
        w.resources.subjectWide.map((d) => d.id),
        [docSubjA],
      );
      assert.equal(w.importantQuestions.count, 1);
      assert.equal(w.performance.module?.accuracy, 20);
      const r2 = await ws(alice, { subject: subjA, module: modA2 });
      assert.ok(r2.ok);
      assert.equal(r2.workspace.importantQuestions.count, 0);
      assert.equal(r2.workspace.resources.scoped.length, 0);
    });
    it("forged / cross-semester / cross-subject ids fall back silently", async () => {
      for (const params of [
        { subject: otherSubj },
        { subject: FOREIGN },
        { subject: "junk" },
        { subject: subjA + "'" },
      ]) {
        const r = await ws(alice, params);
        assert.ok(r.ok);
        assert.equal(
          r.workspace.selection.subject,
          null,
          JSON.stringify(params),
        );
      }
      const { data: bmods } = await alice.db
        .from("modules")
        .select("id")
        .eq("subject_id", subjB)
        .limit(1);
      const cross = await ws(alice, { subject: subjA, module: bmods![0].id });
      assert.ok(cross.ok);
      assert.equal(cross.workspace.selection.subject?.id, subjA);
      assert.equal(
        cross.workspace.selection.module,
        null,
        "module of another subject dropped",
      );
      const forgedMod = await ws(alice, { subject: subjA, module: FOREIGN });
      assert.ok(forgedMod.ok && forgedMod.workspace.selection.module === null);
    });
    it("another semester's student sees neither alice's subjects, resources nor performance", async () => {
      const r = await ws(carol, { subject: subjA, module: modA1 });
      assert.ok(r.ok);
      const w = r.workspace;
      assert.equal(w.selection.subject, null, "subjA is not in carol's scope");
      assert.ok(w.subjects.every((s) => s.id !== subjA));
      assert.ok(w.subjects.some((s) => s.id === otherSubj));
      const r2 = await ws(carol, { subject: otherSubj });
      assert.ok(r2.ok);
      assert.deepEqual(
        r2.workspace.resources.general.map((d) => d.id),
        [docOther],
      );
      assert.equal(r2.workspace.resources.scoped.length, 0);
      assert.equal(r2.workspace.performance.hasActivity, false);
      assert.equal(r2.workspace.importantQuestions.count, 0);
    });
    it("cross-user: a forged user id in the context yields no activity for alice's data", async () => {
      const bob = await onboard(await signUp("bob@examprep.test"), sem3);
      const r = await getExamPrepWorkspace(
        { db: bob.db, user: { id: alice.id }, profile: bob.profile, now: NOW },
        { subject: subjA },
      );
      assert.ok(r.ok);
      assert.equal(r.workspace.performance.hasActivity, false);
      assert.equal(r.workspace.savedAnswers.count, 0);
    });
    it("anonymous client → generic failure, no DB detail", async () => {
      const anon = createSupabase<Database>(SB, "anon", {
        auth: { persistSession: false },
      });
      const r = await getExamPrepWorkspace(
        { db: anon, user: { id: alice.id }, profile: alice.profile, now: NOW },
        {},
      );
      assert.equal(r.ok, false);
      if (!r.ok) assert.doesNotMatch(r.message, /permission|denied|42501/i);
    });
    it("incomplete profile scope → empty workspace, no query", async () => {
      const r = await getExamPrepWorkspace(
        {
          db: alice.db,
          user: { id: alice.id },
          profile: { scheme_id: null, branch_id: null, semester_id: null },
          now: NOW,
        },
        { subject: subjA },
      );
      assert.ok(r.ok);
      assert.equal(r.workspace.subjects.length, 0);
    });
  });
});
