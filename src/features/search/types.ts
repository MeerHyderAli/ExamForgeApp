import type { PyqExamSession } from "@/types";
import type { DocumentType, ResourceAccess } from "@/types/document";

export const ACADEMIC_SEARCH_RESULT_TYPES = ["subject", "note", "pyq", "important-question", "answer"] as const;
export type AcademicSearchResultType = (typeof ACADEMIC_SEARCH_RESULT_TYPES)[number];

export const ACADEMIC_SEARCH_FILTER_TYPES = ["all", ...ACADEMIC_SEARCH_RESULT_TYPES] as const;
export type AcademicSearchFilterType = (typeof ACADEMIC_SEARCH_FILTER_TYPES)[number];

export const SEARCH_TYPE_LABELS: Record<AcademicSearchFilterType, string> = {
  all: "All",
  subject: "Subjects",
  note: "Notes & resources",
  pyq: "PYQs",
  "important-question": "Important Questions",
  answer: "Answers",
};

export const SEARCH_RESULT_TYPE_LABELS: Record<AcademicSearchResultType, string> = {
  subject: "Subject",
  note: "Resource",
  pyq: "PYQ",
  "important-question": "Important Question",
  answer: "Answer",
};

export interface SearchSubjectOption {
  id: string;
  name: string;
  code: string | null;
  order: number;
  modules: SearchModuleOption[];
}

export interface SearchModuleOption {
  id: string;
  name: string;
  number: number;
  subjectId: string;
}

export interface AcademicSearchFilters {
  q: string;
  normalizedQ: string;
  type: AcademicSearchFilterType;
  subjectId: string | null;
  moduleId: string | null;
  examYear: number | null;
  examSession: PyqExamSession | null;
  page: number;
  pageSize: number;
}

export type AcademicSearchStateKind = "no-query" | "invalid-query" | "invalid-filter" | "results" | "error";

export interface AcademicSearchPageInfo {
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** Number of matches inside the bounded candidate window, not a database-wide COUNT(*). */
  windowCount: number;
}

export interface AcademicSearchResult {
  id: string;
  type: AcademicSearchResultType;
  title: string;
  description: string | null;
  href: string;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  moduleId: string | null;
  moduleName: string | null;
  moduleNumber: number | null;
  schemeName: string | null;
  branchName: string | null;
  semesterNumber: number | null;
  examYear: number | null;
  examSession: PyqExamSession | null;
  createdAt: string | null;
  resourceAccess: ResourceAccess | null;
  documentType: DocumentType | null;
  score: number;
  tieBreaker: string;
}

export interface AcademicSearchState {
  kind: AcademicSearchStateKind;
  filters: AcademicSearchFilters;
  subjectOptions: SearchSubjectOption[];
  moduleOptions: SearchModuleOption[];
  results: AcademicSearchResult[];
  pageInfo: AcademicSearchPageInfo;
  message: string | null;
}

export interface AcademicSearchScope {
  schemeId: string;
  branchId: string;
  semesterId: string;
  schemeName: string | null;
  branchName: string | null;
  semesterNumber: number | null;
}
