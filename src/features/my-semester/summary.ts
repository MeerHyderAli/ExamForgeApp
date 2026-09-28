import "server-only";

import { getStudentPerformanceAnalytics } from "@/features/performance/core";
import type { SubjectPerformance } from "@/features/performance/types";
import { computeExamReadiness } from "@/features/readiness/core";
import { READINESS_LABEL, READINESS_TREND_WINDOW, type ReadinessStatus } from "@/features/readiness/constants";
import { getMyStudyPlanWithProgress } from "@/features/study-progress/core";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { listPyqFilterCounts } from "@/lib/data/pyqs";
import type { DbClient } from "@/lib/data/types";
import { subjectHubHref } from "@/lib/navigation/academic-context";
import type { ProfileWithAcademics, SubjectWithModules } from "@/types";

export const MY_SEMESTER_MESSAGES = {
  unavailable: "Your semester dashboard is temporarily unavailable. Please try again.",
  invalidScope: "Your academic profile is incomplete. Update your profile to see My Semester.",
} as const;

export const MY_SEMESTER_FILTERS = ["all", "notes", "pyqs", "important-questions", "study-tasks"] as const;
export type MySemesterFilter = (typeof MY_SEMESTER_FILTERS)[number];

const FILTER_SET = new Set<string>(MY_SEMESTER_FILTERS);
const SEMESTER_ROW_LIMIT = 5_000;

type ParamValue = string | string[] | undefined;
const first = (value: ParamValue) => (Array.isArray(value) ? value[0] : value);

export function parseMySemesterFilter(params: Record<string, ParamValue> | null | undefined): MySemesterFilter {
  const raw = first(params?.filter);
  return raw && FILTER_SET.has(raw) ? (raw as MySemesterFilter) : "all";
}

export interface MySemesterAcademicContext {
  schemeName: string | null;
  branchName: string | null;
  semesterNumber: number | null;
}

export interface CountAvailability {
  count: number | null;
  available: boolean;
}

export interface SubjectPerformanceSummary {
  attemptedQuizzes: number;
  accuracy: number | null;
  status: SubjectPerformance["status"];
}

export interface SubjectReadinessSummary {
  status: ReadinessStatus;
  label: string;
}

export interface SubjectStudyPlanSummary extends CountAvailability {
  completedToday: number | null;
  nextTaskTitle: string | null;
}

export interface MySemesterSubjectSummary {
  subject: SubjectWithModules;
  activeModuleCount: number;
  href: string;
  notes: CountAvailability;
  pyqs: CountAvailability;
  importantQuestions: CountAvailability;
  answers: CountAvailability;
  studyPlan: SubjectStudyPlanSummary;
  performance: SubjectPerformanceSummary | null;
  readiness: SubjectReadinessSummary | null;
}

export interface SemesterCoverageSummary {
  subjectsWithNotes: number | null;
  subjectsWithPyqs: number | null;
  subjectsWithImportantQuestions: number | null;
  subjectsWithAnswers: number | null;
  subjectsWithStudyTasks: number | null;
}

export interface MySemesterSummary {
  academic: MySemesterAcademicContext;
  subjects: MySemesterSubjectSummary[];
  totals: {
    subjectCount: number;
  } & SemesterCoverageSummary;
  degraded: {
    notes: boolean;
    pyqs: boolean;
    importantQuestions: boolean;
    answers: boolean;
    studyPlan: boolean;
    performance: boolean;
    readiness: boolean;
  };
}

export type MySemesterResult = { ok: true; summary: MySemesterSummary } | { ok: false; message: string };

export interface MySemesterContext {
  db: DbClient;
  user: { id: string };
  profile: ProfileWithAcademics;
  now?: Date;
}

interface ProfileScope {
  scheme_id: string;
  branch_id: string;
  semester_id: string;
}

export interface SemesterResourceCountSources {
  notes: Map<string, number> | null;
  pyqs: Map<string, number> | null;
  importantQuestions: Map<string, number> | null;
  answers: Map<string, number> | null;
}

export interface SemesterStudyPlanSource {
  taskCounts: Map<string, number>;
  completedCounts: Map<string, number>;
  nextTaskTitles: Map<string, string>;
  degraded: boolean;
}

export interface SemesterPerformanceSource {
  performanceBySubject: Map<string, SubjectPerformanceSummary>;
  readinessBySubject: Map<string, SubjectReadinessSummary>;
}

export interface MySemesterDeps {
  listSubjects: (db: DbClient, profile: ProfileScope) => Promise<SubjectWithModules[]>;
  loadResourceCounts: (ctx: MySemesterContext, subjects: readonly SubjectWithModules[], scope: ProfileScope) => Promise<SemesterResourceCountSources>;
  loadStudyPlan: (ctx: MySemesterContext) => Promise<SemesterStudyPlanSource | null>;
  loadPerformance: (ctx: MySemesterContext) => Promise<SemesterPerformanceSource | null>;
}

function hasScope(profile: ProfileWithAcademics): profile is ProfileWithAcademics & ProfileScope {
  return Boolean(profile.scheme_id && profile.branch_id && profile.semester_id);
}

function academicLabels(profile: ProfileWithAcademics): MySemesterAcademicContext {
  return {
    schemeName: profile.academic?.scheme?.name ?? null,
    branchName: profile.academic?.branch?.name ?? null,
    semesterNumber: profile.academic?.semester?.number ?? null,
  };
}

function activeSubjectsOnly(subjects: readonly SubjectWithModules[], scope: ProfileScope): SubjectWithModules[] {
  return subjects
    .filter((subject) => subject.is_active && subject.scheme_id === scope.scheme_id && subject.branch_id === scope.branch_id && subject.semester_id === scope.semester_id)
    .map((subject) => ({
      ...subject,
      modules: subject.modules.filter((module) => module.is_active).sort((a, b) => a.number - b.number || a.name.localeCompare(b.name)),
    }));
}

function countAvailable(count: number | null): CountAvailability {
  return { count, available: count !== null };
}

function countRowsBySubject(rows: readonly { subject_id: string | null }[], subjectIds: readonly string[], options: { semesterWideForEverySubject?: boolean } = {}): Map<string, number> {
  const ids = new Set(subjectIds);
  const counts = new Map<string, number>();
  let semesterWide = 0;
  for (const row of rows) {
    if (row.subject_id === null) {
      semesterWide++;
      continue;
    }
    if (!ids.has(row.subject_id)) continue;
    counts.set(row.subject_id, (counts.get(row.subject_id) ?? 0) + 1);
  }
  if (options.semesterWideForEverySubject && semesterWide > 0) {
    for (const id of subjectIds) counts.set(id, (counts.get(id) ?? 0) + semesterWide);
  }
  return counts;
}

async function listSemesterSubjects(db: DbClient, profile: ProfileScope): Promise<SubjectWithModules[]> {
  const subjects = await listSubjectsWithModules(db, { semesterId: profile.semester_id });
  return activeSubjectsOnly(subjects, profile);
}

async function loadDocumentSubjectCounts(db: DbClient, scope: ProfileScope, subjectIds: readonly string[]): Promise<Map<string, number>> {
  const { data, error } = await db
    .from("student_documents")
    .select("subject_id")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id)
    .range(0, SEMESTER_ROW_LIMIT - 1);
  if (error) throw error;
  return countRowsBySubject(data ?? [], subjectIds, { semesterWideForEverySubject: true });
}

async function loadImportantQuestionSubjectCounts(db: DbClient, scope: ProfileScope, subjectIds: readonly string[]): Promise<Map<string, number>> {
  const { data, error } = await db
    .from("student_important_questions")
    .select("subject_id")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id)
    .range(0, SEMESTER_ROW_LIMIT - 1);
  if (error) throw error;
  return countRowsBySubject(data ?? [], subjectIds);
}

async function loadAnswerSubjectCounts(db: DbClient, userId: string, subjectIds: readonly string[]): Promise<Map<string, number>> {
  if (subjectIds.length === 0) return new Map();
  const { data, error } = await db
    .from("generated_answers")
    .select("subject_id")
    .eq("user_id", userId)
    .in("subject_id", [...subjectIds])
    .range(0, SEMESTER_ROW_LIMIT - 1);
  if (error) throw error;
  return countRowsBySubject(data ?? [], subjectIds);
}

async function loadPyqSubjectCounts(db: DbClient, scope: ProfileScope, subjectIds: readonly string[]): Promise<Map<string, number>> {
  const ids = new Set(subjectIds);
  const rows = await listPyqFilterCounts(db, {
    branchId: scope.branch_id,
    schemeId: scope.scheme_id,
    semesterId: scope.semester_id,
  });
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.facet === "subject" && ids.has(row.value)) counts.set(row.value, row.count);
  }
  return counts;
}

async function loadSemesterResourceCounts(ctx: MySemesterContext, subjects: readonly SubjectWithModules[], scope: ProfileScope): Promise<SemesterResourceCountSources> {
  const subjectIds = subjects.map((subject) => subject.id);
  const [notes, pyqs, importantQuestions, answers] = await Promise.all([
    loadDocumentSubjectCounts(ctx.db, scope, subjectIds).catch(() => null),
    loadPyqSubjectCounts(ctx.db, scope, subjectIds).catch(() => null),
    loadImportantQuestionSubjectCounts(ctx.db, scope, subjectIds).catch(() => null),
    loadAnswerSubjectCounts(ctx.db, ctx.user.id, subjectIds).catch(() => null),
  ]);
  return { notes, pyqs, importantQuestions, answers };
}

async function loadSemesterStudyPlan(ctx: MySemesterContext): Promise<SemesterStudyPlanSource | null> {
  const result = await getMyStudyPlanWithProgress({ db: ctx.db, user: ctx.user, profile: ctx.profile, now: ctx.now });
  if (!result.ok) return null;
  const completed = new Set(result.value.completedTaskIds);
  const taskCounts = new Map<string, number>();
  const completedCounts = new Map<string, number>();
  const nextTaskTitles = new Map<string, string>();
  for (const task of result.value.plan.tasks) {
    if (!task.subjectId) continue;
    taskCounts.set(task.subjectId, (taskCounts.get(task.subjectId) ?? 0) + 1);
    if (completed.has(task.id)) completedCounts.set(task.subjectId, (completedCounts.get(task.subjectId) ?? 0) + 1);
    if (!completed.has(task.id) && !nextTaskTitles.has(task.subjectId)) nextTaskTitles.set(task.subjectId, task.title);
  }
  return { taskCounts, completedCounts, nextTaskTitles, degraded: result.value.degraded };
}

async function loadSemesterPerformance(ctx: MySemesterContext): Promise<SemesterPerformanceSource | null> {
  const now = ctx.now ?? new Date();
  const result = await getStudentPerformanceAnalytics({ db: ctx.db, user: ctx.user, profile: ctx.profile, now }, { trendWindow: READINESS_TREND_WINDOW });
  if (!result.ok) return null;

  const performanceBySubject = new Map<string, SubjectPerformanceSummary>();
  for (const subject of result.analytics.subjects) {
    performanceBySubject.set(subject.subjectId, {
      attemptedQuizzes: subject.completedAttempts,
      accuracy: subject.accuracy,
      status: subject.status,
    });
  }

  const readiness = computeExamReadiness(result.analytics, result.trend ?? null, { subjectId: null, moduleId: null }, { complete: result.trend?.complete ?? true, now });
  const readinessBySubject = new Map<string, SubjectReadinessSummary>();
  for (const subject of readiness.subjects) {
    readinessBySubject.set(subject.subjectId, { status: subject.status, label: READINESS_LABEL[subject.status] });
  }
  return { performanceBySubject, readinessBySubject };
}

const DEFAULT_DEPS: MySemesterDeps = {
  listSubjects: listSemesterSubjects,
  loadResourceCounts: loadSemesterResourceCounts,
  loadStudyPlan: loadSemesterStudyPlan,
  loadPerformance: loadSemesterPerformance,
};

function subjectsWith(counts: Map<string, number> | null, subjects: readonly SubjectWithModules[]): number | null {
  if (!counts) return null;
  return subjects.filter((subject) => (counts.get(subject.id) ?? 0) > 0).length;
}

export async function loadMySemesterSummary(ctx: MySemesterContext, deps: MySemesterDeps = DEFAULT_DEPS): Promise<MySemesterResult> {
  if (!hasScope(ctx.profile)) return { ok: false, message: MY_SEMESTER_MESSAGES.invalidScope };
  const scope: ProfileScope = { scheme_id: ctx.profile.scheme_id, branch_id: ctx.profile.branch_id, semester_id: ctx.profile.semester_id };
  try {
    const subjects = activeSubjectsOnly(await deps.listSubjects(ctx.db, scope), scope);
    const [resources, studyPlan, performance] = await Promise.all([
      deps.loadResourceCounts(ctx, subjects, scope),
      deps.loadStudyPlan(ctx).catch(() => null),
      deps.loadPerformance(ctx).catch(() => null),
    ]);

    const summaries: MySemesterSubjectSummary[] = subjects.map((subject) => ({
      subject,
      activeModuleCount: subject.modules.length,
      href: subjectHubHref(subject.id),
      notes: countAvailable(resources.notes?.get(subject.id) ?? (resources.notes ? 0 : null)),
      pyqs: countAvailable(resources.pyqs?.get(subject.id) ?? (resources.pyqs ? 0 : null)),
      importantQuestions: countAvailable(resources.importantQuestions?.get(subject.id) ?? (resources.importantQuestions ? 0 : null)),
      answers: countAvailable(resources.answers?.get(subject.id) ?? (resources.answers ? 0 : null)),
      studyPlan: {
        ...countAvailable(studyPlan?.taskCounts.get(subject.id) ?? (studyPlan ? 0 : null)),
        completedToday: studyPlan?.completedCounts.get(subject.id) ?? (studyPlan ? 0 : null),
        nextTaskTitle: studyPlan?.nextTaskTitles.get(subject.id) ?? null,
      },
      performance: performance?.performanceBySubject.get(subject.id) ?? null,
      readiness: performance?.readinessBySubject.get(subject.id) ?? null,
    }));

    return {
      ok: true,
      summary: {
        academic: academicLabels(ctx.profile),
        subjects: summaries,
        totals: {
          subjectCount: subjects.length,
          subjectsWithNotes: subjectsWith(resources.notes, subjects),
          subjectsWithPyqs: subjectsWith(resources.pyqs, subjects),
          subjectsWithImportantQuestions: subjectsWith(resources.importantQuestions, subjects),
          subjectsWithAnswers: subjectsWith(resources.answers, subjects),
          subjectsWithStudyTasks: studyPlan ? summaries.filter((subject) => (subject.studyPlan.count ?? 0) > 0).length : null,
        },
        degraded: {
          notes: resources.notes === null,
          pyqs: resources.pyqs === null,
          importantQuestions: resources.importantQuestions === null,
          answers: resources.answers === null,
          studyPlan: studyPlan === null || studyPlan.degraded,
          performance: performance === null,
          readiness: performance === null,
        },
      },
    };
  } catch {
    return { ok: false, message: MY_SEMESTER_MESSAGES.unavailable };
  }
}

export function filterMySemesterSubjects(subjects: readonly MySemesterSubjectSummary[], filter: MySemesterFilter): MySemesterSubjectSummary[] {
  switch (filter) {
    case "notes":
      return subjects.filter((subject) => (subject.notes.count ?? 0) > 0);
    case "pyqs":
      return subjects.filter((subject) => (subject.pyqs.count ?? 0) > 0);
    case "important-questions":
      return subjects.filter((subject) => (subject.importantQuestions.count ?? 0) > 0);
    case "study-tasks":
      return subjects.filter((subject) => (subject.studyPlan.count ?? 0) > 0);
    case "all":
      return [...subjects];
  }
}

export function countLabel(count: number | null, singular: string, plural = `${singular}s`): string {
  if (count === null) return "Unavailable";
  return `${count} ${count === 1 ? singular : plural}`;
}
