import { getStudentPerformanceAnalytics, type PerformanceContext } from "@/features/performance/core";
import type { ModulePerformance, PerformanceTrend, StudentPerformanceAnalytics, SubjectPerformance, SubjectTrend } from "@/features/performance/types";
import { academicContextFromParams, examPrepHref, quizHref, studyPlanHref, type SearchParamsLike } from "@/lib/navigation/academic-context";

import {
  READINESS_DECLINE_THRESHOLD,
  READINESS_MESSAGES,
  READINESS_MIN_COVERAGE_PERCENT,
  READINESS_MIN_QUESTIONS,
  READINESS_ORDER,
  READINESS_STATUSES,
  READINESS_STRONG_ACCURACY,
  READINESS_TREND_WINDOW,
  type ReadinessStatus,
} from "./constants";
import type { ExamReadiness, ModuleReadiness, ReadinessAction, ReadinessOverview, ReadinessResult, SubjectReadiness } from "./types";

/**
 * Exam readiness (Phase 19) — a DERIVED decision layer over the Phase 12A
 * analytics DTO and the Phase 13 30-day trend. Nothing here re-aggregates
 * attempts: accuracy, module status, coverage inputs and trend all come
 * from `getStudentPerformanceAnalytics` (same 5 bulk queries, same
 * current-semester scope, same completed-attempt rules). Pure functions
 * below; the only I/O is in `getExamReadiness`.
 *
 * Decision matrix (risk first):
 *   1. 0 completed attempts                              → NOT_STARTED
 *   2. < 5 completed questions                           → INSUFFICIENT_DATA
 *   3. any module `needs_improvement`, or subject itself
 *      `needs_improvement` (accuracy < 50)               → NEEDS_REVISION
 *   4. accuracy ≥ 75 and coverage < 100 %                → ALMOST_READY
 *   5. accuracy ≥ 75 and 30-day trend declining          → ALMOST_READY
 *   6. accuracy ≥ 75, coverage 100 %, no weak module,
 *      not declining                                     → READY
 *   7. otherwise (accuracy 50–74.9)                      → BUILDING
 */

// ------------------------------------------------------------- modules

export function toModuleReadiness(m: ModulePerformance): ModuleReadiness {
  return {
    moduleId: m.moduleId,
    moduleName: m.moduleName,
    moduleNumber: m.moduleNumber,
    state: m.completedAttempts === 0 ? "not_attempted" : m.status,
    accuracy: m.accuracy,
    questionsAnswered: m.questionsAttempted,
    completedAttempts: m.completedAttempts,
  };
}

export function moduleLabel(m: Pick<ModuleReadiness, "moduleNumber" | "moduleName">): string {
  return m.moduleNumber !== null ? `Module ${m.moduleNumber} — ${m.moduleName}` : m.moduleName;
}

const byWorstAccuracy = (a: ModuleReadiness, b: ModuleReadiness) => (a.accuracy ?? 101) - (b.accuracy ?? 101) || (a.moduleNumber ?? 0) - (b.moduleNumber ?? 0);
const byNumber = (a: ModuleReadiness, b: ModuleReadiness) => (a.moduleNumber ?? 0) - (b.moduleNumber ?? 0) || a.moduleName.localeCompare(b.moduleName);

// -------------------------------------------------------------- status

export interface ReadinessFacts {
  readonly completedAttempts: number;
  readonly questionsAnswered: number;
  readonly accuracy: number | null;
  readonly subjectStatus: SubjectPerformance["status"];
  readonly weakModuleCount: number;
  readonly moduleCoveragePercent: number;
  readonly recentTrend: SubjectTrend["trend"] | null;
  readonly recentDelta: number | null;
}

/** The single readiness rule. Pure; thresholds from ./constants. */
export function classifyReadiness(f: ReadinessFacts): ReadinessStatus {
  if (f.completedAttempts === 0) return "NOT_STARTED";
  if (f.questionsAnswered < READINESS_MIN_QUESTIONS || f.accuracy === null) return "INSUFFICIENT_DATA";
  if (f.weakModuleCount > 0 || f.subjectStatus === "needs_improvement") return "NEEDS_REVISION";
  if (f.accuracy >= READINESS_STRONG_ACCURACY) {
    if (f.moduleCoveragePercent < READINESS_MIN_COVERAGE_PERCENT) return "ALMOST_READY";
    if (f.recentTrend === "declining" && f.recentDelta !== null && f.recentDelta <= -READINESS_DECLINE_THRESHOLD) return "ALMOST_READY";
    return "READY";
  }
  return "BUILDING";
}

// -------------------------------------------------------------- actions

function buildActions(subjectId: string, subjectName: string, status: ReadinessStatus, focus: readonly ModuleReadiness[]): { primary: ReadinessAction; secondary: ReadinessAction[] } {
  const first = focus[0] ?? null;
  const secondary: ReadinessAction[] = [];
  let primary: ReadinessAction;
  if (status === "READY") {
    primary = { kind: "exam_prep", label: `Revise ${subjectName}`, href: examPrepHref(subjectId), moduleId: null };
    secondary.push({ kind: "practice_subject", label: `Take a timed exam in ${subjectName}`, href: quizHref(subjectId, null, "exam"), moduleId: null });
  } else if (first) {
    const verb = first.state === "not_attempted" ? "Start" : "Practice";
    primary = { kind: "practice_module", label: `${verb} ${moduleLabel(first)}`, href: quizHref(subjectId, first.moduleId), moduleId: first.moduleId };
    secondary.push({ kind: "study_plan", label: `Study plan for ${moduleLabel(first)}`, href: studyPlanHref(subjectId, first.moduleId), moduleId: first.moduleId });
  } else if (status === "NOT_STARTED" || status === "INSUFFICIENT_DATA") {
    primary = { kind: "practice_subject", label: `Start a quiz in ${subjectName}`, href: quizHref(subjectId), moduleId: null };
    secondary.push({ kind: "study_plan", label: `Study plan for ${subjectName}`, href: studyPlanHref(subjectId), moduleId: null });
  } else {
    primary = { kind: "practice_subject", label: `Continue practising ${subjectName}`, href: quizHref(subjectId), moduleId: null };
    secondary.push({ kind: "study_plan", label: `Study plan for ${subjectName}`, href: studyPlanHref(subjectId), moduleId: null });
  }
  if (primary.kind !== "exam_prep") secondary.push({ kind: "exam_prep", label: `Open exam prep for ${subjectName}`, href: examPrepHref(subjectId, first?.moduleId ?? null), moduleId: first?.moduleId ?? null });
  return { primary, secondary };
}

// ---------------------------------------------------------- explanation

function explain(s: Omit<SubjectReadiness, "explanation" | "primaryAction" | "secondaryActions">): string {
  const cov = `${s.modulesAttempted} of ${s.moduleCount} modules practised`;
  const acc = s.accuracy === null ? "no graded questions yet" : `${s.accuracy}% accuracy over ${s.questionsAnswered} ${s.questionsAnswered === 1 ? "question" : "questions"}`;
  switch (s.status) {
    case "NOT_STARTED":
      return `No completed quiz in ${s.subjectName} yet. Readiness is measured from completed quizzes only.`;
    case "INSUFFICIENT_DATA":
      return `Only ${s.questionsAnswered} completed ${s.questionsAnswered === 1 ? "question" : "questions"} so far — at least ${READINESS_MIN_QUESTIONS} are needed before readiness can be judged.`;
    case "NEEDS_REVISION":
      return s.criticalModules.length > 0
        ? `${s.criticalModules.length === 1 ? moduleLabel(s.criticalModules[0]) + " is" : `${s.criticalModules.length} modules are`} below the improvement threshold (${acc}, ${cov}).`
        : `Overall accuracy is below the improvement threshold (${acc}, ${cov}).`;
    case "ALMOST_READY":
      return s.moduleCoveragePercent < READINESS_MIN_COVERAGE_PERCENT
        ? `Accuracy is strong (${acc}), but ${s.unattemptedModuleCount} ${s.unattemptedModuleCount === 1 ? "module has" : "modules have"} not been practised yet (${cov}).`
        : `Accuracy is strong (${acc}) and every module is practised, but your 30-day accuracy declined by ${Math.abs(s.recentDelta ?? 0)} percentage points.`;
    case "READY":
      return `All ${s.moduleCount} modules practised with ${acc}. No module currently needs improvement.`;
    case "BUILDING":
      return `Preparation is underway: ${acc}, ${cov}. Accuracy is below the ${READINESS_STRONG_ACCURACY}% strong threshold.`;
  }
}

// -------------------------------------------------------------- subject

/** Pure: one subject's analytics + its 30-day trend → readiness. */
export function computeSubjectReadiness(perf: SubjectPerformance, trend: SubjectTrend | null): SubjectReadiness {
  const modules = perf.modules.map(toModuleReadiness).sort(byNumber);
  const moduleCount = modules.length;
  const attempted = modules.filter((m) => m.state !== "not_attempted");
  const critical = modules.filter((m) => m.state === "needs_improvement").sort(byWorstAccuracy);
  const unattempted = modules.filter((m) => m.state === "not_attempted");
  const insufficient = modules.filter((m) => m.state === "insufficient_data");
  const moduleCoveragePercent = moduleCount === 0 ? 0 : Math.round((attempted.length / moduleCount) * 1000) / 10;
  const status = classifyReadiness({
    completedAttempts: perf.completedAttempts,
    questionsAnswered: perf.questionsAttempted,
    accuracy: perf.accuracy,
    subjectStatus: perf.status,
    weakModuleCount: critical.length,
    moduleCoveragePercent,
    recentTrend: trend?.trend ?? null,
    recentDelta: trend?.accuracyDelta ?? null,
  });
  // Focus = P1 critical → P2 unattempted → P3 insufficient-data; each module at most once.
  const focus = [...critical, ...unattempted, ...insufficient];
  const base = {
    subjectId: perf.subjectId,
    subjectName: perf.subjectName,
    subjectCode: perf.subjectCode,
    status,
    accuracy: perf.accuracy,
    completedAttempts: perf.completedAttempts,
    questionsAnswered: perf.questionsAttempted,
    moduleCount,
    modulesAttempted: attempted.length,
    moduleCoveragePercent,
    strongModuleCount: modules.filter((m) => m.state === "strong").length,
    weakModuleCount: critical.length,
    unattemptedModuleCount: unattempted.length,
    recentAccuracy: trend?.currentAccuracy ?? null,
    recentDelta: trend?.accuracyDelta ?? null,
    recentTrend: trend?.trend ?? null,
    criticalModules: critical,
    focusModules: focus,
    modules,
  };
  const { primary, secondary } = buildActions(perf.subjectId, perf.subjectName, status, focus);
  return { ...base, primaryAction: primary, secondaryActions: secondary, explanation: explain(base) };
}

export function compareReadiness(a: SubjectReadiness, b: SubjectReadiness): number {
  return READINESS_ORDER[a.status] - READINESS_ORDER[b.status] || a.subjectName.localeCompare(b.subjectName);
}

export function computeReadinessOverview(subjects: readonly SubjectReadiness[]): ReadinessOverview {
  const counts = Object.fromEntries(READINESS_STATUSES.map((s) => [s, 0])) as Record<ReadinessStatus, number>;
  for (const s of subjects) counts[s.status]++;
  return { subjectCount: subjects.length, counts };
}

// ---------------------------------------------------------------- whole

/**
 * Pure: analytics DTO (+ optional trend) + already-validated selection →
 * readiness DTO. `trend` null (e.g. degraded) simply disables the recency rule.
 */
export function computeExamReadiness(
  analytics: StudentPerformanceAnalytics,
  trend: PerformanceTrend | null,
  selection: { subjectId: string | null; moduleId: string | null },
  options: { complete: boolean; now: Date }
): ExamReadiness {
  const trendBySubject = new Map((trend?.subjectTrends ?? []).map((t) => [t.subjectId, t]));
  const subjects = analytics.subjects.map((s) => computeSubjectReadiness(s, trendBySubject.get(s.subjectId) ?? null)).sort(compareReadiness);
  const subject = selection.subjectId ? (subjects.find((s) => s.subjectId === selection.subjectId) ?? null) : null;
  const focusModule = subject && selection.moduleId ? (subject.modules.find((m) => m.moduleId === selection.moduleId) ?? null) : null;
  return {
    overview: computeReadinessOverview(subjects),
    subjects,
    selection: { subject, module: focusModule },
    hasEvidence: subjects.some((s) => s.completedAttempts > 0),
    complete: options.complete,
    trendWindow: READINESS_TREND_WINDOW,
    computedAt: options.now.toISOString(),
  };
}

/**
 * Loader: Phase 12A/13 engine (5 bulk queries, current-semester scope) →
 * Phase 17 context validation against the SAME subject tree → pure
 * readiness. No readiness-specific reads, nothing persisted.
 */
export async function getExamReadiness(ctx: PerformanceContext, params: SearchParamsLike): Promise<ReadinessResult> {
  const now = ctx.now ?? new Date();
  const result = await getStudentPerformanceAnalytics({ ...ctx, now }, { trendWindow: READINESS_TREND_WINDOW });
  if (!result.ok) return { ok: false, message: READINESS_MESSAGES.unavailable };
  const tree = result.analytics.subjects.map((s) => ({ id: s.subjectId, modules: s.modules.map((m) => ({ id: m.moduleId })) }));
  const resolved = academicContextFromParams(params, tree);
  const complete = result.trend ? result.trend.complete : true;
  return { ok: true, readiness: computeExamReadiness(result.analytics, result.trend ?? null, { subjectId: resolved.subject?.id ?? null, moduleId: resolved.module?.id ?? null }, { complete, now }) };
}
