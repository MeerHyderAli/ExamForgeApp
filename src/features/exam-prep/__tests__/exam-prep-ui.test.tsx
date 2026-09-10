/** Phase 14 — /exam-prep components server-rendered against workspace DTO fixtures. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { ExamPrepSkeleton } from "@/components/exam-prep/exam-prep-loading";
import { ExamPrepView } from "@/components/exam-prep/exam-prep-view";
import { ModuleSelector } from "@/components/exam-prep/module-selector";
import { SubjectSelector } from "@/components/exam-prep/subject-selector";
import { APP_NAV_LINKS, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import type {
  ModulePerformance,
  SubjectPerformance,
} from "@/features/performance/types";
import type { StudentSafeDocument } from "@/types/document";

import type { ExamPrepSubjectOption, ExamPrepWorkspace } from "../types";
import { buildQuickActions } from "../workspace";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const U = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DS = U(1),
  OS = U(2),
  DS_M1 = U(11),
  DS_M2 = U(12),
  USER_ID = U(777);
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
  { id: OS, name: "Operating Systems", code: null, modules: [] },
];
const M2: ModulePerformance = {
  moduleId: DS_M2,
  moduleName: "Trees",
  moduleNumber: 2,
  subjectId: DS,
  subjectName: "Data Structures",
  attempts: 3,
  completedAttempts: 3,
  questionsAttempted: 42,
  correctAnswers: 24,
  incorrectAnswers: 18,
  accuracy: 58,
  answersGenerated: 2,
  lastActivityAt: "2026-09-08T00:00:00Z",
  status: "average",
};
const M1: ModulePerformance = {
  ...M2,
  moduleId: DS_M1,
  moduleName: "Arrays",
  moduleNumber: 1,
  attempts: 0,
  completedAttempts: 0,
  questionsAttempted: 0,
  correctAnswers: 0,
  incorrectAnswers: 0,
  accuracy: null,
  answersGenerated: 0,
  lastActivityAt: null,
  status: "insufficient_data",
};
const S: SubjectPerformance = {
  subjectId: DS,
  subjectName: "Data Structures",
  subjectCode: "BCS304",
  attempts: 3,
  completedAttempts: 3,
  questionsAttempted: 42,
  correctAnswers: 24,
  incorrectAnswers: 18,
  accuracy: 58,
  answersGenerated: 2,
  lastActivityAt: "2026-09-08T00:00:00Z",
  modules: [M1, M2],
  status: "average",
};
const doc = (
  id: number,
  o: Partial<StudentSafeDocument>,
): StudentSafeDocument =>
  ({
    id: U(id),
    title: `Doc ${id}`,
    description: null,
    document_type: "pyq",
    source_type: "unknown",
    source_name: null,
    exam_year: 2025,
    exam_session: "jan",
    subject_id: DS,
    module_id: null,
    scheme_id: "s",
    branch_id: "b",
    semester_id: "sem",
    mime_type: "application/pdf",
    file_size: 1024,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    ...o,
  }) as StudentSafeDocument;

const trendSummary = {
  currentAccuracy: 58,
  previousAccuracy: 45,
  accuracyDelta: 13,
  trend: "improving" as const,
  currentQuestions: 20,
  previousQuestions: 22,
  currentQuizAttempts: 2,
  previousQuizAttempts: 1,
};
const WS: ExamPrepWorkspace = {
  subjects: SUBJECTS,
  selection: { subject: SUBJECTS[0], module: SUBJECTS[0].modules[1] },
  overview: {
    subjectName: "Data Structures",
    subjectCode: "BCS304",
    moduleLabel: "Module 2 — Trees",
    summary:
      "Focus on this module using important questions, study material, and practice quizzes.",
    accuracy: 58,
    questionsAttempted: 42,
    status: "average",
    trend: "improving",
    priority: "P3",
  },
  resources: {
    scoped: [
      doc(101, {
        module_id: DS_M2,
        title: "Trees notes",
        document_type: "important_questions",
      }),
    ],
    subjectWide: [doc(102, { title: "DS PYQ 2025" })],
    general: [
      doc(103, {
        subject_id: null,
        document_type: "syllabus",
        title: "Semester syllabus",
      }),
    ],
    pyqCount: 1,
    available: true,
    truncated: false,
  },
  importantQuestions: {
    available: true,
    count: 25,
    href: "/important-questions",
    filteredByModule: false,
  },
  performance: {
    available: true,
    subject: S,
    module: M2,
    subjectTrend: {
      subjectId: DS,
      subjectName: "Data Structures",
      ...trendSummary,
    },
    moduleTrend: {
      subjectId: DS,
      subjectName: "Data Structures",
      moduleId: DS_M2,
      moduleName: "Trees",
      moduleNumber: 2,
      ...trendSummary,
    },
    priority: "P3",
    hasActivity: true,
  },
  savedAnswers: { count: 4, href: "/answers?saved=true" },
  nextStep: {
    source: "planner",
    title: "Revise Module 2 (Data Structures)",
    reason: "Average accuracy — a quick revision keeps it fresh.",
    href: "/important-questions",
    cta: "Start",
    priority: "P3",
    task: null,
  },
  quickActions: buildQuickActions({
    subject: SUBJECTS[0],
    module: SUBJECTS[0].modules[1],
  }),
  degraded: [],
};

describe("Exam prep UI (Phase 14)", () => {
  it("subject selection: links per subject, selected state announced, URL-driven", () => {
    const h = html(<SubjectSelector subjects={SUBJECTS} selectedId={DS} />);
    assert.ok(h.includes("Choose a subject"));
    assert.ok(
      h.includes(`href="/exam-prep?subject=${DS}"`) &&
        h.includes(`href="/exam-prep?subject=${OS}"`),
    );
    assert.match(
      h,
      new RegExp(
        `<a aria-current="true"[^>]*href="/exam-prep\\?subject=${DS}"`,
      ),
    );
    assert.equal((h.match(/aria-current="true"/g) ?? []).length, 1);
    assert.ok(h.includes(">Selected<"));
    assert.ok(text(h).includes("BCS304 · 2 modules"));
  });

  it("module selection: All Modules + each module; selected one announced", () => {
    const h = html(
      <ModuleSelector subject={SUBJECTS[0]} selectedModuleId={DS_M2} />,
    );
    assert.ok(
      h.includes(`href="/exam-prep?subject=${DS}"`) &&
        h.includes("All Modules"),
    );
    assert.ok(
      h.includes(`href="/exam-prep?subject=${DS}&amp;module=${DS_M2}"`),
    );
    assert.match(
      h,
      /aria-current="true"[^>]*>Module 2 — Trees<span class="sr-only"> \(selected\)<\/span>/,
    );
    const none = html(
      <ModuleSelector subject={SUBJECTS[1]} selectedModuleId={null} />,
    );
    assert.ok(none.includes("No modules are listed for this subject yet"));
  });

  it("full workspace: overview, next step, resources (grouped), IQ CTA, quiz CTA, saved CTA, performance", () => {
    const h = html(<ExamPrepView workspace={WS} />);
    const t = text(h);
    assert.ok(h.includes('data-exam-prep-selection="module"'));
    assert.ok(t.includes("Data Structures") && t.includes("Module 2 — Trees"));
    assert.ok(t.includes("Focus on this module using important questions"));
    assert.ok(t.includes("58%") && t.includes("42"));
    assert.ok(
      h.includes('data-status="average"') &&
        h.includes('data-trend="improving"') &&
        h.includes('data-priority="P3"'),
    );
    assert.ok(
      h.includes('data-next-step-source="planner"') &&
        t.includes("Revise Module 2 (Data Structures)") &&
        h.includes('href="/important-questions"'), // fixture href (DTO-provided)
    );
    assert.ok(
      h.includes('data-resource-group="For Trees"') &&
        h.includes('data-resource-group="Elsewhere in Data Structures"') &&
        h.includes('data-resource-group="General (semester-wide)"'),
    );
    assert.ok(
      t.includes("Trees notes") &&
        t.includes("DS PYQ 2025") &&
        t.includes("Semester syllabus"),
    );
    assert.ok(t.includes("1 previous year paper available"));
    assert.ok(
      t.includes("25 published questions for Module 2") &&
        t.includes("Practice important questions"),
    );
    assert.ok(t.includes("opens pre-filtered to this selection"), "Phase 17: IQ deep-link is real");
    // Phase 15/17: exam AND practice CTAs carry the validated selection.
    assert.ok(
      h.includes(`href="/quiz?subject=${DS}&amp;module=${DS_M2}"`) &&
        t.includes("Practice quiz") &&
        h.includes(`href="/quiz?mode=exam&amp;subject=${DS}&amp;module=${DS_M2}"`) &&
        t.includes("Take an exam") &&
        t.includes("Data Structures, Module 2"),
    );
    assert.ok(!t.includes("Start Module 2 Quiz"));
    assert.ok(
      h.includes('href="/answers?saved=true"') && t.includes("4 saved answers"),
    );
    assert.ok(h.includes(`href="/answers?subject=${DS}&amp;module=${DS_M2}"`));
    assert.ok(
      h.includes(`href="/student-corner?subject=${DS}&amp;module=${DS_M2}"`) &&
        t.includes("Explore Student Corner"),
    );
    assert.ok(
      h.includes('href="/performance"') && h.includes(`href="/study-plan?subject=${DS}&amp;module=${DS_M2}"`),
    );
    // headings are semantic and every section is labelled
    for (const id of [
      "exam-prep-overview-heading",
      "exam-prep-next-heading",
      "exam-prep-resources-heading",
      "exam-prep-iq-heading",
      "exam-prep-practice-heading",
      "exam-prep-progress-heading",
    ])
      assert.ok(h.includes(`aria-labelledby="${id}"`), id);
    // nothing internal leaks
    assert.ok(
      !t.includes(USER_ID) &&
        !t.includes(DS_M2) &&
        !h.includes("documents/") &&
        !h.includes("data-key"),
    );
  });

  it("subject-level view lists per-module status without recomputing; no module selector state", () => {
    const w: ExamPrepWorkspace = {
      ...WS,
      selection: { subject: SUBJECTS[0], module: null },
      overview: { ...WS.overview!, moduleLabel: "All Modules" },
      performance: { ...WS.performance, module: null, moduleTrend: null },
    };
    const h = html(<ExamPrepView workspace={w} />);
    assert.ok(h.includes('data-exam-prep-selection="subject"'));
    assert.ok(
      text(h).includes("Module 1 — Arrays") &&
        text(h).includes("Module 2 — Trees"),
    );
    assert.ok(
      h.includes('data-status="insufficient_data"'),
      "unattempted module shown as not enough data, not 0%",
    );
    assert.ok(!text(h).includes("0%"));
  });

  it("no selection: subject list + quick actions + explore next step; no workspace sections", () => {
    const w: ExamPrepWorkspace = {
      ...WS,
      selection: { subject: null, module: null },
      overview: null,
      nextStep: {
        source: "explore",
        title: "Choose a subject to start preparing",
        reason: "Pick a subject above, or browse your semester's resources.",
        href: "/student-corner",
        cta: "Explore Student Corner",
        priority: null,
        task: null,
      },
      quickActions: buildQuickActions({ subject: null, module: null }),
    };
    const h = html(<ExamPrepView workspace={w} />);
    assert.ok(
      h.includes('data-exam-prep-selection="none"') &&
        h.includes("Or jump straight in"),
    );
    assert.ok(!h.includes('data-exam-prep-section="resources"'));
    assert.ok(
      h.includes('href="/student-corner"') &&
        h.includes('href="/answers?saved=true"'),
    );
  });

  it("empty states: no subjects, no resources, no IQ, no performance, no saved answers, degraded notice", () => {
    assert.ok(
      html(<ExamPrepView workspace={{ ...WS, subjects: [] }} />).includes(
        "Your academic subjects are not available yet.",
      ),
    );
    const w: ExamPrepWorkspace = {
      ...WS,
      resources: {
        scoped: [],
        subjectWide: [],
        general: [doc(103, { subject_id: null, document_type: "syllabus" })],
        pyqCount: 0,
        available: true,
        truncated: false,
      },
      importantQuestions: {
        available: true,
        count: 0,
        href: "/important-questions",
        filteredByModule: false,
      },
      performance: {
        available: true,
        subject: {
          ...S,
          modules: [
            M1,
            {
              ...M2,
              questionsAttempted: 0,
              attempts: 0,
              accuracy: null,
              status: "insufficient_data",
            },
          ],
        },
        module: {
          ...M2,
          questionsAttempted: 0,
          attempts: 0,
          accuracy: null,
          status: "insufficient_data",
        },
        subjectTrend: null,
        moduleTrend: null,
        priority: "P2",
        hasActivity: false,
      },
      savedAnswers: { count: 0, href: "/answers?saved=true" },
      degraded: [],
    };
    const t = text(html(<ExamPrepView workspace={w} />));
    assert.ok(t.includes("No resources are available for this module yet."));
    assert.ok(
      t.includes("No important questions have been published for Module 2 yet"),
    );
    assert.ok(
      t.includes(
        "No performance data yet. Complete a quiz to start tracking your performance.",
      ) && t.includes("Start a quiz"),
    );
    assert.ok(
      t.includes("You haven't saved any answers yet.") &&
        t.includes("Browse important questions"),
    );
    const deg = text(
      html(
        <ExamPrepView
          workspace={{
            ...WS,
            degraded: ["performance"],
            performance: {
              available: false,
              subject: null,
              module: null,
              subjectTrend: null,
              moduleTrend: null,
              priority: null,
              hasActivity: false,
            },
            savedAnswers: { count: null, href: "/answers?saved=true" },
          }}
        />,
      ),
    );
    assert.ok(
      deg.includes("couldn't be loaded (performance data)") &&
        deg.includes("Performance data couldn't be loaded right now") &&
        deg.includes("Trees notes"),
      "rest of workspace still rendered",
    );
    assert.ok(
      deg.includes("Your saved answers are ready for revision"),
      "unknown count is not shown as 0",
    );
  });

  it("loading skeleton and link card", () => {
    const l = html(<ExamPrepSkeleton />);
    assert.ok(
      l.includes('aria-busy="true"') &&
        l.includes('aria-label="Loading exam preparation"'),
    );
    const c = html(
      <ExamPrepLinkCard
        title="Prepare for your exam"
        description="d"
        cta="Prepare for your exam"
      />,
    );
    assert.ok(
      c.includes('href="/exam-prep"') && c.includes("Prepare for your exam"),
    );
  });

  it("navigation & entry points: desktop nav + user menu + quick action; mobile bar still six; CTAs on performance/study-plan/student-corner", async () => {
    assert.ok(
      APP_NAV_LINKS.some(
        (l) => l.href === "/exam-prep" && l.label === "Exam Prep",
      ),
    );
    assert.equal(MOBILE_NAV_LINKS.length, 6);
    assert.ok(!MOBILE_NAV_LINKS.some((l) => l.href === "/exam-prep"));
    assert.match(
      await readFile("src/components/layout/user-menu.tsx", "utf8"),
      /href="\/exam-prep"/,
    );
    assert.match(
      await readFile("src/components/dashboard/quick-actions.tsx", "utf8"),
      /href: "\/exam-prep"/,
    );
    assert.match(
      await readFile(
        "src/components/performance/performance-dashboard.tsx",
        "utf8",
      ),
      /ExamPrepLinkCard[\s\S]*Prepare for your exam/,
    );
    assert.match(
      await readFile(
        "src/components/study-planner/study-plan-view.tsx",
        "utf8",
      ),
      /cta="Open Exam Prep"/,
    );
    assert.match(
      await readFile(
        "src/app/(protected)/(app)/student-corner/page.tsx",
        "utf8",
      ),
      /cta="Prepare for exam"/,
    );
    const page = await readFile(
      "src/app/(protected)/(app)/exam-prep/page.tsx",
      "utf8",
    );
    assert.match(page, /requireOnboardedUser\(\)/);
    assert.match(
      page,
      /getExamPrepWorkspace\(\{ db, user: \{ id: user\.id \}, profile \}, params\)/,
    );
    assert.doesNotMatch(page, /"use client"|createBrowserClient/);
    for (const f of [
      "exam-prep-view",
      "subject-selector",
      "module-selector",
      "preparation-overview",
      "preparation-next-step",
      "preparation-resources",
      "preparation-important-questions",
      "preparation-practice",
      "preparation-progress",
    ]) {
      assert.doesNotMatch(
        await readFile(`src/components/exam-prep/${f}.tsx`, "utf8"),
        /"use client"|supabase/i,
        f,
      );
    }
  });
});
