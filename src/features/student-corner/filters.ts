import { DOCUMENT_TYPES, EXAM_SESSION_LABELS, type DocumentType, type ExamSession, type StudentSafeDocument } from "@/types/document";
import type { SubjectWithModules } from "@/types";

/**
 * Student Corner filter model — framework-free so it is unit-testable and
 * can later move server-side (pagination / server search) without changing
 * the UI contract. URL params are parsed defensively: anything malformed
 * falls back to the default. IDs from the URL are only ever used to narrow
 * an already-authorized, server-loaded list — they can't widen access.
 */
export interface ResourceFilterState {
  type: DocumentType | "all";
  subjectId: string | null;
  moduleId: string | null;
  q: string;
}

export const DEFAULT_FILTERS: ResourceFilterState = { type: "all", subjectId: null, moduleId: null, q: "" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ParamValue = string | string[] | undefined;
const first = (v: ParamValue) => (Array.isArray(v) ? v[0] : v);

/**
 * Parse `?type=&subject=&module=&q=` against the student's real subjects:
 * unknown/foreign subject or module ids are dropped (not exposed, not an
 * error), and a module is only kept when it belongs to the kept subject.
 */
export function parseResourceFilters(
  params: Record<string, ParamValue>,
  subjects: readonly SubjectWithModules[]
): ResourceFilterState {
  const rawType = first(params.type);
  const type = (DOCUMENT_TYPES as readonly string[]).includes(rawType ?? "") ? (rawType as DocumentType) : "all";

  const rawSubject = first(params.subject);
  const subject = rawSubject && UUID.test(rawSubject) ? subjects.find((s) => s.id === rawSubject) : undefined;

  const rawModule = first(params.module);
  const moduleId =
    subject && rawModule && UUID.test(rawModule) && subject.modules.some((m) => m.id === rawModule) ? rawModule : null;

  const q = (first(params.q) ?? "").slice(0, 100).trim();
  return { type, subjectId: subject?.id ?? null, moduleId, q };
}

export function resourceFiltersToQuery(f: ResourceFilterState): string {
  const p = new URLSearchParams();
  if (f.type !== "all") p.set("type", f.type);
  if (f.subjectId) p.set("subject", f.subjectId);
  if (f.moduleId) p.set("module", f.moduleId);
  if (f.q) p.set("q", f.q);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function hasActiveResourceFilters(f: ResourceFilterState): boolean {
  return f.type !== "all" || f.subjectId !== null || f.moduleId !== null || f.q !== "";
}

/** Lookup tables built once from the student's subjects (names for cards + search). */
export interface AcademicNames {
  subjects: Map<string, string>;
  modules: Map<string, { name: string; number: number }>;
}

export function buildAcademicNames(subjects: readonly SubjectWithModules[]): AcademicNames {
  const names: AcademicNames = { subjects: new Map(), modules: new Map() };
  for (const s of subjects) {
    names.subjects.set(s.id, s.name);
    for (const m of s.modules) names.modules.set(m.id, { name: m.name, number: m.number });
  }
  return names;
}

function sessionLabel(session: string | null): string {
  return session && session in EXAM_SESSION_LABELS ? EXAM_SESSION_LABELS[session as ExamSession] : "";
}

/** Case-insensitive haystack of student-safe metadata for one document. */
export function searchText(doc: StudentSafeDocument, names: AcademicNames): string {
  const mod = doc.module_id ? names.modules.get(doc.module_id) : undefined;
  return [
    doc.title,
    doc.description ?? "",
    doc.subject_id ? (names.subjects.get(doc.subject_id) ?? "") : "semester-wide",
    mod ? `module ${mod.number} ${mod.name}` : "",
    doc.exam_year ? String(doc.exam_year) : "",
    sessionLabel(doc.exam_session),
    doc.exam_session ?? "",
    doc.source_name ?? "",
  ]
    .join(" \n ")
    .toLowerCase();
}

/**
 * Scope rule (brief §8):
 *  - All subjects            → everything (semester-wide + subject + module)
 *  - Specific subject        → semester-wide + that subject (incl. its modules)
 *  - Specific module         → only that module
 * Type and search narrow the result further; filters never reset each other.
 */
export function applyResourceFilters(
  docs: readonly StudentSafeDocument[],
  f: ResourceFilterState,
  names: AcademicNames
): StudentSafeDocument[] {
  const q = f.q.trim().toLowerCase();
  return docs.filter((d) => {
    if (f.type !== "all" && d.document_type !== f.type) return false;
    if (f.moduleId) {
      if (d.module_id !== f.moduleId) return false;
    } else if (f.subjectId) {
      if (d.subject_id !== null && d.subject_id !== f.subjectId) return false;
    }
    if (q && !searchText(d, names).includes(q)) return false;
    return true;
  });
}

/** Real counts derived from loaded data (never a separate query). */
export function countByType(docs: readonly StudentSafeDocument[]): Record<DocumentType | "all", number> {
  const counts = { all: docs.length } as Record<DocumentType | "all", number>;
  for (const t of DOCUMENT_TYPES) counts[t] = 0;
  for (const d of docs) counts[d.document_type] += 1;
  return counts;
}
