import { isUuid } from "@/lib/navigation/academic-context";
import { PYQ_EXAM_SESSIONS, PYQ_EXAM_YEAR_MAX, PYQ_EXAM_YEAR_MIN, type PyqExamSession } from "@/types";

import { normalizeSearchQuery } from "./normalize";
import {
  ACADEMIC_SEARCH_FILTER_TYPES,
  type AcademicSearchFilterType,
  type AcademicSearchFilters,
  type SearchModuleOption,
  type SearchSubjectOption,
} from "./types";

export const SEARCH_DEFAULT_PAGE_SIZE = 20;
export const SEARCH_MAX_PAGE_SIZE = 50;
export const SEARCH_MAX_PAGE = 10;

export type ParamValue = string | string[] | undefined;
export type SearchParamsLike = Record<string, ParamValue>;

const TYPE_ALIASES: Record<string, AcademicSearchFilterType> = {
  all: "all",
  subject: "subject",
  subjects: "subject",
  note: "note",
  notes: "note",
  resource: "note",
  resources: "note",
  pyq: "pyq",
  pyqs: "pyq",
  "important-question": "important-question",
  "important-questions": "important-question",
  important_question: "important-question",
  important_questions: "important-question",
  iq: "important-question",
  iqs: "important-question",
  question: "important-question",
  questions: "important-question",
  answer: "answer",
  answers: "answer",
};

const SESSION_ALIASES: Record<string, PyqExamSession> = {
  january: "jan",
  jan: "jan",
  june: "jun",
  jun: "jun",
  july: "jul",
  jul: "jul",
  december: "dec",
  dec: "dec",
  other: "other",
};

const first = (value: ParamValue): string | undefined => (Array.isArray(value) ? value[0] : value);
const firstOf = (...values: ParamValue[]): string | undefined => {
  for (const value of values) {
    const raw = first(value);
    if (raw !== undefined) return raw;
  }
  return undefined;
};

function parseType(value: ParamValue): AcademicSearchFilterType {
  const raw = first(value)?.trim().toLowerCase().replace(/[\s_]+/g, "-") ?? "all";
  if (TYPE_ALIASES[raw]) return TYPE_ALIASES[raw];
  return (ACADEMIC_SEARCH_FILTER_TYPES as readonly string[]).includes(raw) ? (raw as AcademicSearchFilterType) : "all";
}

function parsePositiveInt(value: ParamValue, fallback: number, min: number, max: number): number {
  const raw = first(value);
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function parseExamYearValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= PYQ_EXAM_YEAR_MIN && n <= PYQ_EXAM_YEAR_MAX ? n : null;
}

function parseExamSessionValue(raw: string | undefined): PyqExamSession | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const session = SESSION_ALIASES[normalized] ?? normalized;
  return (PYQ_EXAM_SESSIONS as readonly string[]).includes(session) ? (session as PyqExamSession) : null;
}

export interface ParsedAcademicSearchFilters {
  filters: AcademicSearchFilters;
  invalidFilter: boolean;
  invalidQuery: boolean;
  queryIssue: "empty" | "too_short" | "too_long" | null;
}

export function moduleOptionsFor(subjects: readonly SearchSubjectOption[], subjectId: string | null): SearchModuleOption[] {
  if (subjectId) return subjects.find((subject) => subject.id === subjectId)?.modules ?? [];
  return subjects.flatMap((subject) => subject.modules);
}

/**
 * Raw URL state → validated search filters. Academic ids are resolved only
 * against the caller's already-authorized subject tree; invalid ids never
 * widen the search scope.
 */
export function parseAcademicSearchParams(params: SearchParamsLike, subjects: readonly SearchSubjectOption[]): ParsedAcademicSearchFilters {
  const normalized = normalizeSearchQuery(first(params.q));
  const rawSubject = first(params.subject);
  const rawModule = first(params.module);
  const hasSubjectParam = rawSubject !== undefined && rawSubject.trim() !== "";
  const hasModuleParam = rawModule !== undefined && rawModule.trim() !== "";

  let invalidFilter = false;
  let subjectId: string | null = null;
  let moduleId: string | null = null;

  if (hasSubjectParam) {
    const id = rawSubject && isUuid(rawSubject) ? rawSubject.toLowerCase() : null;
    const subject = id ? subjects.find((item) => item.id === id) : null;
    if (subject) subjectId = subject.id;
    else invalidFilter = true;
  }

  if (hasModuleParam) {
    const id = rawModule && isUuid(rawModule) ? rawModule.toLowerCase() : null;
    const subject = subjectId ? subjects.find((item) => item.id === subjectId) : null;
    const mod = id && subject ? subject.modules.find((item) => item.id === id) : null;
    if (mod) moduleId = mod.id;
    else if (!subjectId) invalidFilter = true;
    // A stale or cross-subject module with a valid subject is discarded. This
    // preserves the subject context without broadening to the whole semester.
  }

  const type = parseType(params.type);
  const pyqFiltersAllowed = type === "all" || type === "pyq";

  const filters: AcademicSearchFilters = {
    q: normalized.raw,
    normalizedQ: normalized.normalized,
    type,
    subjectId,
    moduleId,
    examYear: pyqFiltersAllowed ? parseExamYearValue(firstOf(params.year, params.examYear)) : null,
    examSession: pyqFiltersAllowed ? parseExamSessionValue(firstOf(params.session, params.examSession)) : null,
    page: parsePositiveInt(params.page, 1, 1, SEARCH_MAX_PAGE),
    pageSize: parsePositiveInt(params.pageSize, SEARCH_DEFAULT_PAGE_SIZE, 1, SEARCH_MAX_PAGE_SIZE),
  };

  return {
    filters,
    invalidFilter,
    invalidQuery: !normalized.ok && normalized.reason !== "empty",
    queryIssue: normalized.ok ? null : normalized.reason,
  };
}

export function searchFiltersToQuery(filters: AcademicSearchFilters, overrides: Partial<AcademicSearchFilters> = {}): string {
  const next = { ...filters, ...overrides };
  const p = new URLSearchParams();
  const subjectId = next.subjectId || null;
  const moduleId = subjectId ? (next.moduleId || null) : null;
  const pyqFiltersAllowed = next.type === "all" || next.type === "pyq";

  if (next.q) p.set("q", next.q);
  if (next.type !== "all") p.set("type", next.type);
  if (subjectId) p.set("subject", subjectId);
  if (moduleId) p.set("module", moduleId);
  if (pyqFiltersAllowed && next.examYear) p.set("year", String(next.examYear));
  if (pyqFiltersAllowed && next.examSession) p.set("session", next.examSession);
  if (next.page && next.page > 1) p.set("page", String(next.page));
  if (next.pageSize !== SEARCH_DEFAULT_PAGE_SIZE) p.set("pageSize", String(next.pageSize));
  const query = p.toString();
  return query ? `?${query}` : "";
}
