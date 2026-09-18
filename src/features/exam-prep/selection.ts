import type { SubjectWithModules } from "@/types";

import type { ExamPrepSelection, ExamPrepSubjectOption } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type ParamValue = string | string[] | undefined;
const first = (v: ParamValue) => (Array.isArray(v) ? v[0] : v);

/** Student's authorised subjects → selector options (active subjects + active modules only, deterministic order kept from the query). */
export function toSubjectOptions(
  subjects: readonly SubjectWithModules[],
): ExamPrepSubjectOption[] {
  return subjects
    .filter((s) => s.is_active)
    .map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      modules: [...s.modules]
        .filter((m) => m.is_active)
        .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name))
        .map((m) => ({ id: m.id, name: m.name, number: m.number })),
    }));
}

/**
 * `?subject=&module=` against the ALREADY-authorised subject tree. Order:
 * subject must be one of the student's subjects, module must belong to that
 * subject; anything else silently falls back (no error, no detail). URL ids
 * are never used in a query.
 */
export function resolveSelection(
  params: Record<string, ParamValue>,
  subjects: readonly ExamPrepSubjectOption[],
): ExamPrepSelection {
  const rawSubject = first(params.subject);
  const subject =
    rawSubject && UUID.test(rawSubject)
      ? (subjects.find((s) => s.id === rawSubject) ?? null)
      : null;
  if (!subject) return { subject: null, module: null };
  const rawModule = first(params.module);
  const mod =
    rawModule && UUID.test(rawModule)
      ? (subject.modules.find((m) => m.id === rawModule) ?? null)
      : null;
  return { subject, module: mod };
}

export function moduleLabel(
  m: { number: number; name: string } | null,
): string {
  return m ? `Module ${m.number} — ${m.name}` : "All Modules";
}
