import type { ModulePerformance, SubjectPerformance } from "@/features/performance/types";

import { STALE_ACTIVITY_DAYS } from "./constants";
import type { ImportantQuestionFact, ModulePriority, PriorityReason, ResourceFact, StudyPriority } from "./types";

/**
 * Deterministic module priority (Phase 12C). Consumes Phase 12A statuses
 * verbatim — no accuracy is recomputed and no threshold is redefined.
 *
 *  P1 Critical     module status `needs_improvement` (≥ MIN questions, accuracy < AVERAGE threshold)
 *  P2 High         module never attempted (0 questions)            → "not_attempted"
 *                  module attempted but `insufficient_data`         → "insufficient_data"
 *                  module average/strong inside a `needs_improvement` subject → "weak_subject"
 *  P3 Normal       module status `average`                          → "average_performance"
 *                  module `strong` but no activity for STALE days   → "stale"
 *  P4 Maintenance  module `strong` with recent activity             → "strong_recent"
 */
export function assessModulePriority(subject: SubjectPerformance, m: ModulePerformance, now: Date): { priority: StudyPriority; reason: PriorityReason } {
  if (m.status === "needs_improvement") return { priority: "P1", reason: "weak_performance" };
  if (m.status === "insufficient_data") {
    return m.questionsAttempted === 0 && m.attempts === 0 ? { priority: "P2", reason: "not_attempted" } : { priority: "P2", reason: "insufficient_data" };
  }
  if (subject.status === "needs_improvement") return { priority: "P2", reason: "weak_subject" };
  if (m.status === "average") return { priority: "P3", reason: "average_performance" };
  return isStale(m.lastActivityAt, now) ? { priority: "P3", reason: "stale" } : { priority: "P4", reason: "strong_recent" };
}

export function isStale(lastActivityAt: string | null, now: Date): boolean {
  if (!lastActivityAt) return true;
  const t = Date.parse(lastActivityAt);
  return Number.isNaN(t) || now.getTime() - t >= STALE_ACTIVITY_DAYS * 86_400_000;
}

const PRIORITY_RANK: Record<StudyPriority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

/**
 * Stable ordering inside the plan: priority → severity (lower accuracy
 * first; unmeasured = null sorts first because nothing is known yet) →
 * older activity first (never = first) → subject name → module number →
 * module name. Never depends on database return order.
 */
export function compareModulePriority(a: ModulePriority, b: ModulePriority): number {
  const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (p !== 0) return p;
  const accA = a.accuracy ?? -1;
  const accB = b.accuracy ?? -1;
  if (accA !== accB) return accA - accB;
  const tA = a.lastActivityAt ? Date.parse(a.lastActivityAt) : -Infinity;
  const tB = b.lastActivityAt ? Date.parse(b.lastActivityAt) : -Infinity;
  if (tA !== tB) return tA - tB;
  const s = a.subjectName.localeCompare(b.subjectName);
  if (s !== 0) return s;
  const n = (a.moduleNumber ?? Number.MAX_SAFE_INTEGER) - (b.moduleNumber ?? Number.MAX_SAFE_INTEGER);
  if (n !== 0) return n;
  return a.moduleName.localeCompare(b.moduleName);
}

/** Every module of every subject in the (already scoped) analytics, prioritised and sorted. */
export function rankModules(subjects: readonly SubjectPerformance[], importantQuestions: readonly ImportantQuestionFact[], resources: readonly ResourceFact[], now: Date): ModulePriority[] {
  const iqByModule = new Map<string, number>();
  const iqBySubject = new Map<string, number>();
  for (const q of importantQuestions) {
    iqBySubject.set(q.subjectId, (iqBySubject.get(q.subjectId) ?? 0) + 1);
    if (q.moduleId) iqByModule.set(q.moduleId, (iqByModule.get(q.moduleId) ?? 0) + 1);
  }
  const resBySubject = new Map<string, number>();
  let semesterWide = 0;
  for (const r of resources) {
    if (r.subjectId) resBySubject.set(r.subjectId, (resBySubject.get(r.subjectId) ?? 0) + 1);
    else semesterWide++;
  }

  const out: ModulePriority[] = [];
  for (const s of subjects) {
    for (const m of s.modules) {
      const { priority, reason } = assessModulePriority(s, m, now);
      out.push({
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        moduleId: m.moduleId,
        moduleName: m.moduleName,
        moduleNumber: m.moduleNumber,
        priority,
        reason,
        status: m.status,
        accuracy: m.accuracy,
        questionsAttempted: m.questionsAttempted,
        lastActivityAt: m.lastActivityAt,
        importantQuestions: iqByModule.get(m.moduleId) ?? 0,
        subjectResources: (resBySubject.get(s.subjectId) ?? 0) + semesterWide,
      });
    }
  }
  return out.sort(compareModulePriority);
}
