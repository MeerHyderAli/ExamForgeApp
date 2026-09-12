import type { StudentPerformanceAnalytics, SubjectPerformance } from "@/features/performance/types";
import { READINESS_LABEL } from "@/features/readiness/constants";
import { moduleLabel } from "@/features/readiness/core";
import type { ExamReadiness, SubjectReadiness } from "@/features/readiness/types";
import type { StudyPlan, StudyPlanTask } from "@/features/study-planner/types";
import type { AssistantActionKind } from "@/lib/ai";
import {
  CONTEXT_ROUTES,
  examPrepHref,
  importantQuestionsHref,
  quizHref,
  readinessHref,
  studentCornerHref,
  studyPlanHref,
} from "@/lib/navigation/academic-context";
import { IMPORTANT_QUESTION_PRIORITY_LABELS, type StudentImportantQuestion } from "@/types/important-question";
import { DOCUMENT_TYPE_SHORT_LABELS, type StudentSafeDocument } from "@/types/document";

import {
  ASSISTANT_CONTEXT_IMPORTANT_QUESTIONS,
  ASSISTANT_CONTEXT_QUESTION_CHARS,
  ASSISTANT_CONTEXT_RESOURCES,
  ASSISTANT_CONTEXT_SUBJECTS,
  ASSISTANT_CONTEXT_TASKS,
  STARTER_PROMPTS,
} from "./constants";
import type { AssistantAction, AssistantSelection, AssistantSource, AssistantSubjectOption } from "./types";

/**
 * Pure Phase 20 helpers: trusted-context text, source attribution, action
 * mapping and intent detection. No I/O. Everything quoted in the context is
 * a DTO produced by an existing deterministic system (Performance, Readiness,
 * Study Planner, Student Corner, Important Questions) — never a raw row and
 * never anything identifying (user ids, storage keys, admin fields).
 */

// ------------------------------------------------------------ intents

export type AssistantIntent = "progress" | "plan" | "questions" | "resources" | "concept";

const PROGRESS_RE = /\b(performance|accuracy|score|scores|marks|ready|readiness|prepared|weak|strong|improve|progress|how am i doing|where do i stand|trend)\b/i;
const PLAN_RE = /\b(plan|next|revise|revision|schedule|focus|priorit|study next|what should i)\b/i;
const QUESTIONS_RE = /\b(important question|questions?|pyq|previous year|exam question|quiz me|test me|frequently asked)\b/i;
const RESOURCES_RE = /\b(resource|material|notes|syllabus|pdf|document|paper|reference|read)\b/i;

/** Which trusted sections are worth loading for this message (concept questions still get the selection). */
export function detectIntents(message: string): Set<AssistantIntent> {
  const out = new Set<AssistantIntent>();
  if (PROGRESS_RE.test(message)) out.add("progress");
  if (PLAN_RE.test(message)) out.add("plan");
  if (QUESTIONS_RE.test(message)) out.add("questions");
  if (RESOURCES_RE.test(message)) out.add("resources");
  if (out.size === 0) out.add("concept");
  return out;
}

// ------------------------------------------------------------ selection

export function toSubjectOptions(subjects: readonly { id: string; name: string; code: string | null; is_active: boolean; modules: readonly { id: string; name: string; number: number }[] }[]): AssistantSubjectOption[] {
  return subjects
    .filter((s) => s.is_active)
    .map((s) => ({ id: s.id, name: s.name, code: s.code, modules: [...s.modules].sort((a, b) => a.number - b.number || a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name, number: m.number })) }));
}

export function starterPromptsFor(selection: AssistantSelection): readonly string[] {
  if (selection.module) return STARTER_PROMPTS.module;
  if (selection.subject) return STARTER_PROMPTS.subject;
  return STARTER_PROMPTS.none;
}

// ------------------------------------------------------------ context text

export interface TrustedContextInput {
  readonly selection: AssistantSelection;
  readonly academic: { scheme: string | null; branch: string | null; semester: number | null } | null;
  readonly intents: ReadonlySet<AssistantIntent>;
  readonly analytics: StudentPerformanceAnalytics | null;
  readonly readiness: ExamReadiness | null;
  readonly plan: StudyPlan | null;
  readonly importantQuestions: readonly StudentImportantQuestion[] | null;
  readonly resources: readonly StudentSafeDocument[] | null;
}

export interface TrustedContext {
  readonly text: string;
  readonly sources: readonly AssistantSource[];
}

const pct = (n: number | null) => (n === null ? "n/a" : `${n}%`);
const one = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

function subjectPerformanceLines(s: SubjectPerformance): string[] {
  const lines = [`Performance (all-time, completed quizzes only): accuracy ${pct(s.accuracy)}, ${s.questionsAttempted} questions over ${s.completedAttempts} completed quizzes, status ${s.status}.`];
  const mods = s.modules.map((m) => `  - Module ${m.moduleNumber ?? "?"}: ${m.moduleName} — ${m.completedAttempts === 0 ? "not attempted" : `${pct(m.accuracy)} over ${m.questionsAttempted} questions (${m.status})`}`);
  if (mods.length) lines.push("Modules:", ...mods);
  return lines;
}

function subjectReadinessLines(r: SubjectReadiness): string[] {
  const lines = [
    `Readiness status: ${READINESS_LABEL[r.status]}`,
    `Readiness evidence: ${r.modulesAttempted}/${r.moduleCount} modules practised (${r.moduleCoveragePercent}%), ${r.weakModuleCount} module(s) needing revision, ${r.unattemptedModuleCount} not attempted.`,
    `Readiness explanation: ${r.explanation}`,
  ];
  if (r.recentTrend && r.recentTrend !== "insufficient_data") lines.push(`Last 30 days: accuracy ${pct(r.recentAccuracy)}, trend ${r.recentTrend}${r.recentDelta === null ? "" : ` (${r.recentDelta > 0 ? "+" : ""}${r.recentDelta} pp)`}.`);
  if (r.focusModules.length) lines.push(`Suggested focus (ExamForge): ${r.focusModules.slice(0, 3).map(moduleLabel).join("; ")}.`);
  lines.push(`ExamForge next step: ${r.primaryAction.label}.`);
  return lines;
}

function taskLine(t: StudyPlanTask): string {
  return `  - [${t.priority}] ${t.title}${t.subjectName ? ` (${t.subjectName}${t.moduleNumber ? `, Module ${t.moduleNumber}` : ""})` : ""}: ${one(t.reason, 160)}`;
}

/**
 * Assemble the trusted block. Sections are included only when the caller
 * loaded them (intent-driven) AND they have content; every included section
 * is reported as a source so the UI can attribute facts to the right system.
 */
export function buildTrustedContext(input: TrustedContextInput): TrustedContext {
  const { selection, intents } = input;
  const subjectId = selection.subject?.id ?? null;
  const moduleId = selection.module?.id ?? null;
  const lines: string[] = [];
  const sources: AssistantSource[] = [];

  if (input.academic) {
    const a = input.academic;
    lines.push(`Student programme: ${[a.scheme ? `Scheme ${a.scheme}` : null, a.branch, a.semester ? `Semester ${a.semester}` : null].filter(Boolean).join(", ") || "n/a"}.`);
  }
  if (selection.subject) {
    lines.push(`Subject: ${selection.subject.name}${selection.subject.code ? ` (${selection.subject.code})` : ""}`);
    lines.push(`Subject modules: ${selection.subject.modules.map((m) => `Module ${m.number}: ${m.name}`).join("; ")}`);
    if (selection.module) lines.push(`Selected module: Module ${selection.module.number}: ${selection.module.name}`);
  } else {
    lines.push("Subject: none selected (the student is asking in general).");
  }

  const wantsProgress = intents.has("progress") || intents.has("plan");

  if (wantsProgress && input.readiness) {
    if (selection.subject) {
      const r = input.readiness.subjects.find((s) => s.subjectId === subjectId);
      if (r) {
        lines.push("", "--- Exam readiness (ExamForge) ---", ...subjectReadinessLines(r));
        if (moduleId) {
          const m = r.modules.find((x) => x.moduleId === moduleId);
          if (m) lines.push(`Selected module readiness: ${m.state === "not_attempted" ? "not attempted" : `${m.state}, ${pct(m.accuracy)} over ${m.questionsAnswered} questions`}.`);
        }
        sources.push({ kind: "readiness", label: "Exam Readiness", href: readinessHref(subjectId, moduleId) });
      }
    } else if (input.readiness.subjects.length) {
      const c = input.readiness.overview.counts;
      lines.push("", "--- Exam readiness across subjects (ExamForge) ---", `Summary: ${input.readiness.subjects.length} subjects — Ready ${c.READY}, Almost ready ${c.ALMOST_READY}, Needs revision ${c.NEEDS_REVISION}, Building ${c.BUILDING}, Insufficient data ${c.INSUFFICIENT_DATA}, Not started ${c.NOT_STARTED}.`);
      for (const r of input.readiness.subjects.slice(0, ASSISTANT_CONTEXT_SUBJECTS)) lines.push(`  - ${r.subjectName}: ${READINESS_LABEL[r.status]} (accuracy ${pct(r.accuracy)}, ${r.modulesAttempted}/${r.moduleCount} modules practised)`);
      sources.push({ kind: "readiness", label: "Exam Readiness", href: readinessHref() });
    }
    if (!input.readiness.complete) lines.push("Note: readiness is based on partial data (source cap reached).");
  }

  if (wantsProgress && input.analytics) {
    if (selection.subject) {
      const s = input.analytics.subjects.find((x) => x.subjectId === subjectId);
      if (s && s.completedAttempts > 0) {
        lines.push("", "--- Performance (ExamForge) ---", ...subjectPerformanceLines(s));
        sources.push({ kind: "performance", label: "Performance", href: CONTEXT_ROUTES.performance });
      } else if (s) {
        lines.push("", "--- Performance (ExamForge) ---", "No completed quiz in this subject yet.");
        sources.push({ kind: "performance", label: "Performance", href: CONTEXT_ROUTES.performance });
      }
    } else {
      const o = input.analytics.overview;
      lines.push("", "--- Performance overall (ExamForge) ---", `Overall accuracy ${pct(o.overallAccuracy)} over ${o.totalQuestionsAttempted} questions in ${o.completedQuizAttempts} completed quizzes.`);
      if (input.analytics.weakestModule) lines.push(`Weakest module: ${input.analytics.weakestModule.subjectName} — Module ${input.analytics.weakestModule.moduleNumber ?? "?"}: ${input.analytics.weakestModule.moduleName} (${pct(input.analytics.weakestModule.accuracy)}).`);
      if (input.analytics.strongestModule) lines.push(`Strongest module: ${input.analytics.strongestModule.subjectName} — Module ${input.analytics.strongestModule.moduleNumber ?? "?"}: ${input.analytics.strongestModule.moduleName} (${pct(input.analytics.strongestModule.accuracy)}).`);
      sources.push({ kind: "performance", label: "Performance", href: CONTEXT_ROUTES.performance });
    }
  }

  if (intents.has("plan") && input.plan) {
    const tasks = input.plan.tasks.filter((t) => !subjectId || (t.subjectId === subjectId && (!moduleId || t.moduleId === null || t.moduleId === moduleId))).slice(0, ASSISTANT_CONTEXT_TASKS);
    if (tasks.length) {
      lines.push("", "--- Study plan tasks (ExamForge, highest priority first) ---", ...tasks.map(taskLine));
      sources.push({ kind: "study_plan", label: "Study Plan", href: studyPlanHref(subjectId, moduleId) });
    }
  }

  if (intents.has("questions") && input.importantQuestions) {
    const qs = input.importantQuestions.filter((q) => (!subjectId || q.subject_id === subjectId) && (!moduleId || q.module_id === moduleId)).slice(0, ASSISTANT_CONTEXT_IMPORTANT_QUESTIONS);
    if (qs.length) {
      lines.push("", `--- Official ExamForge important questions (${qs.length} shown) ---`, ...qs.map((q) => `  - [${IMPORTANT_QUESTION_PRIORITY_LABELS[q.priority]}${q.marks ? `, ${q.marks} marks` : ""}] ${one(q.question, ASSISTANT_CONTEXT_QUESTION_CHARS)}`));
      sources.push({ kind: "important_questions", label: "Important Questions", href: importantQuestionsHref(subjectId, moduleId) });
    } else {
      lines.push("", "--- Official ExamForge important questions ---", "None published for this selection yet.");
    }
  }

  if (intents.has("resources") && input.resources) {
    const docs = input.resources.filter((d) => (!subjectId || d.subject_id === subjectId || d.subject_id === null) && (!moduleId || d.module_id === null || d.module_id === moduleId)).slice(0, ASSISTANT_CONTEXT_RESOURCES);
    if (docs.length) {
      lines.push("", "--- Published study material in Student Corner (titles only) ---", ...docs.map((d) => `  - [${DOCUMENT_TYPE_SHORT_LABELS[d.document_type]}] ${one(d.title, 120)}${d.exam_year ? ` (${d.exam_year})` : ""}`));
      sources.push({ kind: "resources", label: "Student Corner", href: studentCornerHref(subjectId, moduleId) });
    } else {
      lines.push("", "--- Published study material in Student Corner ---", "None published for this selection yet.");
    }
  }

  return { text: lines.join("\n"), sources };
}

// ------------------------------------------------------------ actions

const ACTION_LABEL: Record<AssistantActionKind, string> = {
  PRACTICE_SUBJECT: "Practice a quiz",
  PRACTICE_MODULE: "Practice this module",
  REVIEW_IMPORTANT_QUESTIONS: "Review important questions",
  OPEN_STUDY_PLAN: "Open study plan",
  OPEN_STUDENT_CORNER: "Open study material",
  OPEN_EXAM_PREP: "Open exam prep",
  VIEW_READINESS: "View exam readiness",
  VIEW_PERFORMANCE: "View performance",
};

/**
 * Model-proposed actions → canonical app links. The model never supplies a
 * URL; every href comes from the Phase 17 builders with the VALIDATED
 * selection. Unknown kinds are impossible (closed enum), module numbers that
 * are not in the selected subject fall back to the subject-level action, and
 * duplicates (by href) are removed. Never more than the schema maximum.
 */
export function mapActions(proposed: readonly { kind: AssistantActionKind; moduleNumber?: number | null }[], selection: AssistantSelection): AssistantAction[] {
  const subjectId = selection.subject?.id ?? null;
  const out: AssistantAction[] = [];
  const seen = new Set<string>();
  for (const p of proposed) {
    const requested = p.moduleNumber ? (selection.subject?.modules.find((m) => m.number === p.moduleNumber) ?? null) : null;
    const mod = requested ?? selection.module;
    const moduleId = mod?.id ?? null;
    let href: string;
    let label = ACTION_LABEL[p.kind];
    switch (p.kind) {
      case "PRACTICE_MODULE":
        if (!subjectId || !mod) {
          href = quizHref(subjectId);
          label = ACTION_LABEL.PRACTICE_SUBJECT;
        } else {
          href = quizHref(subjectId, mod.id);
          label = `Practice Module ${mod.number}`;
        }
        break;
      case "PRACTICE_SUBJECT":
        href = quizHref(subjectId);
        break;
      case "REVIEW_IMPORTANT_QUESTIONS":
        href = importantQuestionsHref(subjectId, moduleId);
        break;
      case "OPEN_STUDY_PLAN":
        href = studyPlanHref(subjectId, moduleId);
        break;
      case "OPEN_STUDENT_CORNER":
        href = studentCornerHref(subjectId, moduleId);
        break;
      case "OPEN_EXAM_PREP":
        href = examPrepHref(subjectId, moduleId);
        break;
      case "VIEW_READINESS":
        href = readinessHref(subjectId, moduleId);
        break;
      case "VIEW_PERFORMANCE":
        href = CONTEXT_ROUTES.performance;
        break;
      default:
        // Unreachable after schema validation; defence in depth — never emit an unknown action.
        continue;
    }
    if (seen.has(href)) continue;
    seen.add(href);
    out.push({ kind: p.kind, label, href });
  }
  return out;
}
