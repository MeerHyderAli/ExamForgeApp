import { loadPerformanceSourceData, type PerformanceSourceData } from "@/lib/data/performance";
import type { DbClient } from "@/lib/data/types";
import type { Profile } from "@/types";

import { buildOverview, buildSubjectPerformance, pickExtreme, summarizeActivity } from "./metrics";
import { generateStudyRecommendations } from "./recommendations";
import type { StudentPerformanceAnalytics } from "./types";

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

export type PerformanceResult = { ok: true; analytics: StudentPerformanceAnalytics } | { ok: false; message: string };

/** Pure: source data → full analytics DTO. Exported for tests and future consumers. */
export function computePerformanceAnalytics(source: PerformanceSourceData, scope: PerformanceContext["profile"], now: Date): StudentPerformanceAnalytics {
  // Defensive scope filter: the semester's subjects must also match the profile's scheme/branch.
  const subjects = source.subjects.filter((s) => s.is_active && s.scheme_id === scope.scheme_id && s.branch_id === scope.branch_id);
  const moduleIds = new Set(subjects.flatMap((s) => s.modules.map((m) => m.id)));
  const attempts = source.attempts.filter((a) => moduleIds.has(a.moduleId));
  const answers = source.answers.filter((a) => moduleIds.has(a.moduleId));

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

/** Loads (4 bulk queries) then computes. Empty profile scope → empty analytics, never a crash. */
export async function getStudentPerformanceAnalytics(ctx: PerformanceContext): Promise<PerformanceResult> {
  const now = ctx.now ?? new Date();
  try {
    if (!ctx.profile.semester_id) {
      return { ok: true, analytics: computePerformanceAnalytics({ subjects: [], attempts: [], answers: [], saved: [] }, ctx.profile, now) };
    }
    const source = await loadPerformanceSourceData(ctx.db, { userId: ctx.user.id, semesterId: ctx.profile.semester_id });
    return { ok: true, analytics: computePerformanceAnalytics(source, ctx.profile, now) };
  } catch {
    return { ok: false, message: PERFORMANCE_MESSAGES.unavailable };
  }
}
