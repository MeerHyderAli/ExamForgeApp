import { loadPerformanceSourceData, type PerformanceSourceData } from "@/lib/data/performance";
import type { DbClient } from "@/lib/data/types";
import type { Profile } from "@/types";

import { buildOverview, buildSubjectPerformance, pickExtreme, summarizeActivity } from "./metrics";
import { generateStudyRecommendations } from "./recommendations";
import { computeTrend } from "./trends";
import type { PerformanceTrend, StudentPerformanceAnalytics } from "./types";
import { PERFORMANCE_SOURCE_ROW_CAP, TREND_MAX_HISTORY_DAYS, type TrendWindow } from "./constants";

/**
 * Performance analytics core (Phase 12A) — framework-free.
 *
 * Scope: the authenticated student's CURRENT scheme/branch/semester (from
 * the session profile, never the client). Activity recorded against
 * subjects of another semester is not shown; the product has no
 * cross-semester history yet. `now` is injected for deterministic windows.
 */

export interface PerformanceContext {
  db: DbClient;
  user: { id: string };
  profile: Pick<Profile, "scheme_id" | "branch_id" | "semester_id">;
  now?: Date;
}

export const PERFORMANCE_MESSAGES = {
  unavailable: "We couldn't load your performance right now. Please try again.",
} as const;

export type PerformanceResult = { ok: true; analytics: StudentPerformanceAnalytics; trend?: PerformanceTrend } | { ok: false; message: string };

/** Current-semester scope filter shared by analytics and trends (single definition). */
function scopeSource(source: PerformanceSourceData, scope: PerformanceContext["profile"]) {
  // Defensive scope filter: the semester's subjects must also match the profile's scheme/branch.
  const subjects = source.subjects.filter((s) => s.is_active && s.scheme_id === scope.scheme_id && s.branch_id === scope.branch_id);
  const moduleIds = new Set(subjects.flatMap((s) => s.modules.map((m) => m.id)));
  const attempts = source.attempts.filter((a) => moduleIds.has(a.moduleId));
  const answers = source.answers.filter((a) => moduleIds.has(a.moduleId));
  return { subjects, attempts, answers };
}

/**
 * Pure: scoped source → Phase 13 trend DTO for one window. Uses the
 * date-bounded `historyAttempts` (Phase 18) so trends never depend on how
 * many all-time rows fit under the cap; `complete` is false only when the
 * bounded history itself, or the answer/bookmark reads, were capped.
 */
export function computePerformanceTrend(source: PerformanceSourceData, scope: PerformanceContext["profile"], window: TrendWindow, now: Date): PerformanceTrend {
  const { subjects, answers } = scopeSource(source, scope);
  const moduleIds = new Set(subjects.flatMap((s) => s.modules.map((m) => m.id)));
  const attempts = source.historyAttempts.filter((a) => moduleIds.has(a.moduleId));
  const complete = !source.historyTruncated && source.answers.length < PERFORMANCE_SOURCE_ROW_CAP && source.saved.length < PERFORMANCE_SOURCE_ROW_CAP;
  return computeTrend({ subjects, attempts, answers, saved: source.saved, complete }, window, now);
}

/** ISO instant of the oldest completion any trend window can need (now − 180 days). */
export function trendHistorySince(now: Date): string {
  return new Date(now.getTime() - TREND_MAX_HISTORY_DAYS * 86_400_000).toISOString();
}

/** Pure: source data → full analytics DTO. Exported for tests and future consumers. */
export function computePerformanceAnalytics(source: PerformanceSourceData, scope: PerformanceContext["profile"], now: Date): StudentPerformanceAnalytics {
  const { subjects, attempts, answers } = scopeSource(source, scope);

  const subjectPerf = buildSubjectPerformance(subjects, attempts, answers);
  const modulePerf = subjectPerf.flatMap((s) => s.modules);
  const strongestSubject = pickExtreme(subjectPerf, "strongest", (s) => s.subjectName);
  const weakestSubject = pickExtreme(subjectPerf, "weakest", (s) => s.subjectName);
  const strongestModule = pickExtreme(modulePerf, "strongest", (m) => `${m.subjectName} ${m.moduleName}`);
  const weakestModule = pickExtreme(modulePerf, "weakest", (m) => `${m.subjectName} ${m.moduleName}`);
  const activity = summarizeActivity({ attempts, answers, saved: source.saved }, now);
  const overview = buildOverview({
    attempts,
    answersGenerated: answers.length,
    savedAnswers: source.saved.length,
    subjects: subjectPerf,
    strongestSubject,
    weakestSubject,
    lastStudyActivityAt: activity.lastActivityAt,
  });
  const recommendations = generateStudyRecommendations(overview, subjectPerf, modulePerf);

  return { overview, subjects: subjectPerf, strongestSubject, weakestSubject, strongestModule, weakestModule, activity, recommendations, computedAt: now.toISOString() };
}

const EMPTY_SOURCE = (historySince: string): PerformanceSourceData => ({ subjects: [], attempts: [], answers: [], saved: [], truncated: false, historyAttempts: [], historySince, historyTruncated: false });

/**
 * Loads (5 bulk queries) then computes. Empty profile scope → empty
 * analytics, never a crash. With `trendWindow` the same source data also
 * yields the Phase 13 trend (no extra queries).
 */
export async function getStudentPerformanceAnalytics(ctx: PerformanceContext, options: { trendWindow?: TrendWindow } = {}): Promise<PerformanceResult> {
  const now = ctx.now ?? new Date();
  try {
    const historySince = trendHistorySince(now);
    const source = ctx.profile.semester_id ? await loadPerformanceSourceData(ctx.db, { userId: ctx.user.id, semesterId: ctx.profile.semester_id, historySince }) : EMPTY_SOURCE(historySince);
    const analytics = computePerformanceAnalytics(source, ctx.profile, now);
    if (options.trendWindow === undefined) return { ok: true, analytics };
    return { ok: true, analytics, trend: computePerformanceTrend(source, ctx.profile, options.trendWindow, now) };
  } catch {
    return { ok: false, message: PERFORMANCE_MESSAGES.unavailable };
  }
}
