import "server-only";

import { listSubjectsWithModules } from "@/lib/data/academic";
import type { DbClient } from "@/lib/data/types";
import { DOCUMENT_TYPES, DOCUMENT_TYPE_SHORT_LABELS, RESOURCE_ACCESS_LEVELS, SOURCE_TYPE_LABELS, type DocumentType, type ResourceAccess, type StudentDocumentRow, type StudentSafeDocument } from "@/types/document";
import { IMPORTANT_QUESTION_PRIORITY_LABELS, PYQ_EXAM_SESSION_LABELS, type ProfileWithAcademics, type StudentImportantQuestion, type StudentPyqFile, type SubjectWithModules } from "@/types";

import { getAcademicSearchDestination } from "./destinations";
import { moduleOptionsFor, parseAcademicSearchParams, SEARCH_MAX_PAGE, SEARCH_MAX_PAGE_SIZE, type SearchParamsLike } from "./filters";
import { scoreSearchFields } from "./ranking";
import { sortAcademicSearchResults } from "./ranking";
import type { AcademicSearchFilterType, AcademicSearchResult, AcademicSearchResultType, AcademicSearchScope, AcademicSearchState, SearchSubjectOption } from "./types";

const SEARCH_CANDIDATE_LIMIT = SEARCH_MAX_PAGE * SEARCH_MAX_PAGE_SIZE + 1;

export const ACADEMIC_SEARCH_MESSAGES = {
  invalidScope: "Your academic profile is incomplete. Update your profile to use search.",
  unavailable: "Academic search is temporarily unavailable. Please try again.",
  noQuery: "Search your subjects, notes, PYQs, important questions and answers.",
  noResults: "No matching academic resources found.",
  invalidFilter: "No matching academic resources found. One or more filters do not belong to your current semester.",
  tooShort: "Enter at least 2 letters or numbers to search.",
  tooLong: "Search queries are limited to 100 normalized characters.",
} as const;

export interface AcademicSearchContext {
  db: DbClient;
  user: { id: string };
  profile: ProfileWithAcademics;
}

interface ProfileScope {
  scheme_id: string;
  branch_id: string;
  semester_id: string;
}

interface AnswerCandidate {
  id: string;
  question: string;
  marks: number | null;
  mode: string;
  created_at: string;
  subject_id: string;
  module_id: string;
  subject: { id: string; name: string; code: string | null } | null;
  module: { id: string; name: string; number: number } | null;
}

export interface SearchCandidateBundle {
  subjects: SubjectWithModules[];
  notes: StudentSafeDocument[];
  pyqs: StudentPyqFile[];
  importantQuestions: StudentImportantQuestion[];
  answers: AnswerCandidate[];
}

export interface AcademicSearchDeps {
  listSubjects: (db: DbClient, scope: ProfileScope) => Promise<SubjectWithModules[]>;
  listNotes: (ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null }, limit: number) => Promise<StudentSafeDocument[]>;
  listPyqs: (ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null; examYear: number | null; examSession: string | null }, limit: number) => Promise<StudentPyqFile[]>;
  listImportantQuestions: (ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null }, limit: number) => Promise<StudentImportantQuestion[]>;
  listAnswers: (ctx: AcademicSearchContext, subjects: readonly SubjectWithModules[], filters: { subjectId: string | null; moduleId: string | null }, limit: number) => Promise<AnswerCandidate[]>;
}

function hasScope(profile: ProfileWithAcademics): profile is ProfileWithAcademics & ProfileScope {
  return Boolean(profile.scheme_id && profile.branch_id && profile.semester_id);
}

function activeScopedSubjects(subjects: readonly SubjectWithModules[], scope: ProfileScope): SubjectWithModules[] {
  return subjects
    .filter((subject) => subject.is_active && subject.scheme_id === scope.scheme_id && subject.branch_id === scope.branch_id && subject.semester_id === scope.semester_id)
    .map((subject) => ({
      ...subject,
      modules: subject.modules.filter((module) => module.is_active).sort((a, b) => a.number - b.number || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    }));
}

async function loadSubjects(db: DbClient, scope: ProfileScope): Promise<SubjectWithModules[]> {
  return activeScopedSubjects(await listSubjectsWithModules(db, { semesterId: scope.semester_id }), scope);
}

function documentType(value: string): DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value) ? (value as DocumentType) : "syllabus";
}

function resourceAccess(value: string): ResourceAccess {
  return (RESOURCE_ACCESS_LEVELS as readonly string[]).includes(value) ? (value as ResourceAccess) : "CORE";
}

function toSafeDocument(row: StudentDocumentRow): StudentSafeDocument {
  return { ...row, document_type: documentType(row.document_type), resource_access: resourceAccess(row.resource_access), source_type: row.source_type as StudentSafeDocument["source_type"] };
}

async function loadNoteCandidates(ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null }, limit: number): Promise<StudentSafeDocument[]> {
  let query = ctx.db
    .from("student_documents")
    .select("*")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  else if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(0, limit - 1);
  if (error) throw error;
  return (data ?? []).map((row) => toSafeDocument(row));
}

async function loadPyqCandidates(ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null; examYear: number | null; examSession: string | null }, limit: number): Promise<StudentPyqFile[]> {
  if (filters.moduleId) return [];
  let query = ctx.db
    .from("student_pyq_files")
    .select("*")
    .eq("branch_id", scope.branch_id)
    .eq("scheme_id", scope.scheme_id)
    .eq("semester_id", scope.semester_id);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.examYear) query = query.eq("exam_year", filters.examYear);
  if (filters.examSession) query = query.eq("exam_session", filters.examSession);
  const { data, error } = await query
    .order("exam_year", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(0, limit - 1);
  if (error) throw error;
  return data ?? [];
}

async function loadImportantQuestionCandidates(ctx: AcademicSearchContext, scope: ProfileScope, filters: { subjectId: string | null; moduleId: string | null }, limit: number): Promise<StudentImportantQuestion[]> {
  let query = ctx.db
    .from("student_important_questions")
    .select("*")
    .eq("scheme_id", scope.scheme_id)
    .eq("branch_id", scope.branch_id)
    .eq("semester_id", scope.semester_id);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  const { data, error } = await query
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(0, limit - 1);
  if (error) throw error;
  return (data ?? []) as StudentImportantQuestion[];
}

async function loadAnswerCandidates(ctx: AcademicSearchContext, subjects: readonly SubjectWithModules[], filters: { subjectId: string | null; moduleId: string | null }, limit: number): Promise<AnswerCandidate[]> {
  const subjectIds = subjects.map((subject) => subject.id);
  if (subjectIds.length === 0) return [];
  let query = ctx.db
    .from("generated_answers")
    .select("id, question, marks, mode, created_at, subject_id, module_id, subject:subjects(id,name,code), module:modules!generated_answers_module_id_fkey(id,name,number)")
    .eq("user_id", ctx.user.id)
    .in("subject_id", subjectIds);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.moduleId) query = query.eq("module_id", filters.moduleId);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(0, limit - 1);
  if (error) throw error;
  return (data ?? []) as unknown as AnswerCandidate[];
}

const DEFAULT_DEPS: AcademicSearchDeps = {
  listSubjects: loadSubjects,
  listNotes: loadNoteCandidates,
  listPyqs: loadPyqCandidates,
  listImportantQuestions: loadImportantQuestionCandidates,
  listAnswers: loadAnswerCandidates,
};

function scopeFrom(profile: ProfileWithAcademics & ProfileScope): AcademicSearchScope {
  return {
    schemeId: profile.scheme_id,
    branchId: profile.branch_id,
    semesterId: profile.semester_id,
    schemeName: profile.academic?.scheme?.name ?? null,
    branchName: profile.academic?.branch?.name ?? null,
    semesterNumber: profile.academic?.semester?.number ?? null,
  };
}

function toSubjectOptions(subjects: readonly SubjectWithModules[]): SearchSubjectOption[] {
  return subjects.map((subject, order) => ({
    id: subject.id,
    name: subject.name,
    code: subject.code,
    order,
    modules: subject.modules.map((module) => ({ id: module.id, name: module.name, number: module.number, subjectId: subject.id })),
  }));
}

function emptyState(kind: AcademicSearchState["kind"], filters: AcademicSearchState["filters"], subjectOptions: SearchSubjectOption[], message: string | null): AcademicSearchState {
  return {
    kind,
    filters,
    subjectOptions,
    moduleOptions: moduleOptionsFor(subjectOptions, filters.subjectId),
    results: [],
    pageInfo: { page: filters.page, pageSize: filters.pageSize, hasMore: false, windowCount: 0 },
    message,
  };
}

function includedTypes(type: AcademicSearchFilterType, filters: { moduleId: string | null; examYear: number | null; examSession: string | null }): AcademicSearchResultType[] {
  let types: AcademicSearchResultType[] = type === "all" ? ["subject", "note", "pyq", "important-question", "answer"] : [type];
  if (filters.examYear || filters.examSession) types = types.filter((item) => item === "pyq");
  if (filters.moduleId) types = types.filter((item) => item !== "subject" && item !== "pyq");
  return types;
}

function asPyqSession(session: string | null): AcademicSearchResult["examSession"] {
  return session && session in PYQ_EXAM_SESSION_LABELS ? (session as AcademicSearchResult["examSession"]) : null;
}

function sessionLabel(session: string | null): string | null {
  return session && session in PYQ_EXAM_SESSION_LABELS ? PYQ_EXAM_SESSION_LABELS[session as keyof typeof PYQ_EXAM_SESSION_LABELS] : session;
}

interface Lookups {
  scope: AcademicSearchScope;
  subjects: Map<string, SubjectWithModules>;
  modules: Map<string, { id: string; name: string; number: number; subjectId: string }>;
  subjectOrder: Map<string, number>;
}

function subjectTie(lookups: Lookups, subjectId: string | null): string {
  if (!subjectId) return "9999";
  return String(lookups.subjectOrder.get(subjectId) ?? 9999).padStart(4, "0");
}

function addIfMatched(out: AcademicSearchResult[], result: Omit<AcademicSearchResult, "score">, query: string, fields: readonly (string | number | null | undefined)[]) {
  const score = scoreSearchFields(query, fields).score;
  if (score > 0) out.push({ ...result, score });
}

function subjectResults(query: string, subjects: readonly SubjectWithModules[], filters: { subjectId: string | null }, lookups: Lookups): AcademicSearchResult[] {
  const out: AcademicSearchResult[] = [];
  for (const subject of subjects) {
    if (filters.subjectId && subject.id !== filters.subjectId) continue;
    addIfMatched(out, {
      id: subject.id,
      type: "subject",
      title: subject.code ? `${subject.code} · ${subject.name}` : subject.name,
      description: subject.credits !== null ? `${subject.credits} credits · ${subject.modules.length} active ${subject.modules.length === 1 ? "module" : "modules"}` : `${subject.modules.length} active ${subject.modules.length === 1 ? "module" : "modules"}`,
      href: getAcademicSearchDestination({ type: "subject", id: subject.id }),
      subjectId: subject.id,
      subjectName: subject.name,
      subjectCode: subject.code,
      moduleId: null,
      moduleName: null,
      moduleNumber: null,
      schemeName: lookups.scope.schemeName,
      branchName: lookups.scope.branchName,
      semesterNumber: lookups.scope.semesterNumber,
      examYear: null,
      examSession: null,
      createdAt: subject.created_at,
      resourceAccess: null,
      documentType: null,
      tieBreaker: `${subjectTie(lookups, subject.id)}:${subject.code ?? ""}:${subject.id}`,
    }, query, [subject.name, subject.code]);
  }
  return out;
}

function noteResults(query: string, docs: readonly StudentSafeDocument[], lookups: Lookups): AcademicSearchResult[] {
  const out: AcademicSearchResult[] = [];
  for (const doc of docs) {
    if (doc.scheme_id !== lookups.scope.schemeId || doc.branch_id !== lookups.scope.branchId || doc.semester_id !== lookups.scope.semesterId) continue;
    if (doc.subject_id && !lookups.subjects.has(doc.subject_id)) continue;
    if (doc.module_id && !lookups.modules.has(doc.module_id)) continue;
    const subject = doc.subject_id ? lookups.subjects.get(doc.subject_id) : null;
    const mod = doc.module_id ? lookups.modules.get(doc.module_id) : null;
    const source = doc.source_name ?? (doc.source_type in SOURCE_TYPE_LABELS ? SOURCE_TYPE_LABELS[doc.source_type] : null);
    addIfMatched(out, {
      id: doc.id,
      type: "note",
      title: doc.title,
      description: doc.description,
      href: getAcademicSearchDestination({ type: "note", id: doc.id, subjectId: doc.subject_id, moduleId: doc.module_id, documentType: doc.document_type }),
      subjectId: doc.subject_id,
      subjectName: subject?.name ?? null,
      subjectCode: subject?.code ?? null,
      moduleId: doc.module_id,
      moduleName: mod?.name ?? null,
      moduleNumber: mod?.number ?? null,
      schemeName: lookups.scope.schemeName,
      branchName: lookups.scope.branchName,
      semesterNumber: lookups.scope.semesterNumber,
      examYear: doc.exam_year,
      examSession: asPyqSession(doc.exam_session),
      createdAt: doc.created_at,
      resourceAccess: doc.resource_access,
      documentType: doc.document_type,
      tieBreaker: `${subjectTie(lookups, doc.subject_id)}:${String(mod?.number ?? 99).padStart(2, "0")}:${doc.created_at}:${doc.id}`,
    }, query, [doc.title, doc.description, subject?.name, subject?.code, mod?.name, mod ? `module ${mod.number}` : null, source, DOCUMENT_TYPE_SHORT_LABELS[doc.document_type], doc.exam_year, sessionLabel(doc.exam_session)]);
  }
  return out;
}

function pyqResults(query: string, files: readonly StudentPyqFile[], lookups: Lookups): AcademicSearchResult[] {
  const out: AcademicSearchResult[] = [];
  for (const file of files) {
    if (file.branch_id !== lookups.scope.branchId || file.scheme_id !== lookups.scope.schemeId || file.semester_id !== lookups.scope.semesterId) continue;
    if (file.subject_id && !lookups.subjects.has(file.subject_id)) continue;
    const title = file.title ?? file.subject_code ?? file.original_filename;
    const examSession = asPyqSession(file.exam_session);
    addIfMatched(out, {
      id: file.id,
      type: "pyq",
      title,
      description: file.description,
      href: getAcademicSearchDestination({ type: "pyq", id: file.id, branchId: file.branch_id, schemeId: file.scheme_id, semesterId: file.semester_id, subjectId: file.subject_id, examYear: file.exam_year, examSession }),
      subjectId: file.subject_id,
      subjectName: file.subject_name,
      subjectCode: file.subject_code,
      moduleId: null,
      moduleName: null,
      moduleNumber: null,
      schemeName: file.scheme_name,
      branchName: file.branch_name,
      semesterNumber: file.semester_number,
      examYear: file.exam_year,
      examSession,
      createdAt: file.created_at,
      resourceAccess: null,
      documentType: null,
      tieBreaker: `${file.exam_year}:${file.exam_session}:${file.subject_code ?? ""}:${file.id}`,
    }, query, [file.collection_title, file.title, file.original_filename, file.exam_year, sessionLabel(file.exam_session), file.exam_session, file.subject_name, file.subject_code, file.source_name, file.description]);
  }
  return out;
}

function importantQuestionResults(query: string, questions: readonly StudentImportantQuestion[], lookups: Lookups): AcademicSearchResult[] {
  const out: AcademicSearchResult[] = [];
  for (const question of questions) {
    if (question.scheme_id !== lookups.scope.schemeId || question.branch_id !== lookups.scope.branchId || question.semester_id !== lookups.scope.semesterId) continue;
    if (!lookups.subjects.has(question.subject_id) || !lookups.modules.has(question.module_id)) continue;
    const subject = lookups.subjects.get(question.subject_id) ?? null;
    const mod = lookups.modules.get(question.module_id) ?? null;
    addIfMatched(out, {
      id: question.id,
      type: "important-question",
      title: question.question,
      description: question.marks ? `${question.marks} marks · ${IMPORTANT_QUESTION_PRIORITY_LABELS[question.priority]}` : IMPORTANT_QUESTION_PRIORITY_LABELS[question.priority],
      href: getAcademicSearchDestination({ type: "important-question", id: question.id, subjectId: question.subject_id, moduleId: question.module_id }),
      subjectId: question.subject_id,
      subjectName: subject?.name ?? null,
      subjectCode: subject?.code ?? null,
      moduleId: question.module_id,
      moduleName: mod?.name ?? null,
      moduleNumber: mod?.number ?? null,
      schemeName: lookups.scope.schemeName,
      branchName: lookups.scope.branchName,
      semesterNumber: lookups.scope.semesterNumber,
      examYear: null,
      examSession: null,
      createdAt: question.created_at,
      resourceAccess: null,
      documentType: null,
      tieBreaker: `${subjectTie(lookups, question.subject_id)}:${String(mod?.number ?? 99).padStart(2, "0")}:${question.created_at}:${question.id}`,
    }, query, [question.question, question.marks, IMPORTANT_QUESTION_PRIORITY_LABELS[question.priority], subject?.name, subject?.code, mod?.name, mod ? `module ${mod.number}` : null]);
  }
  return out;
}

function answerResults(query: string, answers: readonly AnswerCandidate[], lookups: Lookups): AcademicSearchResult[] {
  const out: AcademicSearchResult[] = [];
  for (const answer of answers) {
    if (!lookups.subjects.has(answer.subject_id) || !lookups.modules.has(answer.module_id)) continue;
    const subject = answer.subject_id ? (lookups.subjects.get(answer.subject_id) ?? answer.subject) : answer.subject;
    const mod = answer.module_id ? (lookups.modules.get(answer.module_id) ?? answer.module) : answer.module;
    addIfMatched(out, {
      id: answer.id,
      type: "answer",
      title: answer.question,
      description: [answer.mode === "exam" ? "Exam answer" : "Learning answer", answer.marks ? `${answer.marks} marks` : null].filter(Boolean).join(" · ") || null,
      href: getAcademicSearchDestination({ type: "answer", id: answer.id, subjectId: answer.subject_id, moduleId: answer.module_id }),
      subjectId: answer.subject_id,
      subjectName: subject?.name ?? null,
      subjectCode: subject?.code ?? null,
      moduleId: answer.module_id,
      moduleName: mod?.name ?? null,
      moduleNumber: mod?.number ?? null,
      schemeName: lookups.scope.schemeName,
      branchName: lookups.scope.branchName,
      semesterNumber: lookups.scope.semesterNumber,
      examYear: null,
      examSession: null,
      createdAt: answer.created_at,
      resourceAccess: null,
      documentType: null,
      tieBreaker: `${subjectTie(lookups, answer.subject_id)}:${String(mod?.number ?? 99).padStart(2, "0")}:${answer.created_at}:${answer.id}`,
    }, query, [answer.question, answer.mode, answer.marks, subject?.name, subject?.code, mod?.name, mod ? `module ${mod.number}` : null]);
  }
  return out;
}

function buildLookups(scope: AcademicSearchScope, subjects: readonly SubjectWithModules[]): Lookups {
  const subjectMap = new Map<string, SubjectWithModules>();
  const moduleMap = new Map<string, { id: string; name: string; number: number; subjectId: string }>();
  const orderMap = new Map<string, number>();
  subjects.forEach((subject, index) => {
    subjectMap.set(subject.id, subject);
    orderMap.set(subject.id, index);
    for (const mod of subject.modules) moduleMap.set(mod.id, { id: mod.id, name: mod.name, number: mod.number, subjectId: subject.id });
  });
  return { scope, subjects: subjectMap, modules: moduleMap, subjectOrder: orderMap };
}

export async function loadAcademicSearch(ctx: AcademicSearchContext, rawParams: SearchParamsLike, deps: AcademicSearchDeps = DEFAULT_DEPS): Promise<AcademicSearchState> {
  if (!hasScope(ctx.profile)) {
    const filters = parseAcademicSearchParams(rawParams, []).filters;
    return emptyState("error", filters, [], ACADEMIC_SEARCH_MESSAGES.invalidScope);
  }
  const scope: ProfileScope = { scheme_id: ctx.profile.scheme_id, branch_id: ctx.profile.branch_id, semester_id: ctx.profile.semester_id };
  let subjects: SubjectWithModules[];
  try {
    subjects = activeScopedSubjects(await deps.listSubjects(ctx.db, scope), scope);
  } catch {
    const filters = parseAcademicSearchParams(rawParams, []).filters;
    return emptyState("error", filters, [], ACADEMIC_SEARCH_MESSAGES.unavailable);
  }
  const subjectOptions = toSubjectOptions(subjects);
  const parsed = parseAcademicSearchParams(rawParams, subjectOptions);
  const { filters } = parsed;

  if (parsed.queryIssue === "empty") return emptyState("no-query", filters, subjectOptions, ACADEMIC_SEARCH_MESSAGES.noQuery);
  if (parsed.invalidQuery) {
    const message = parsed.queryIssue === "too_long" ? ACADEMIC_SEARCH_MESSAGES.tooLong : ACADEMIC_SEARCH_MESSAGES.tooShort;
    return emptyState("invalid-query", filters, subjectOptions, message);
  }
  if (parsed.invalidFilter) return emptyState("invalid-filter", filters, subjectOptions, ACADEMIC_SEARCH_MESSAGES.invalidFilter);

  const types = includedTypes(filters.type, filters);
  if (types.length === 0) return emptyState("results", filters, subjectOptions, ACADEMIC_SEARCH_MESSAGES.noResults);

  try {
    const candidateLimit = Math.min(filters.page * filters.pageSize + 1, SEARCH_CANDIDATE_LIMIT);
    const wants = (type: AcademicSearchResultType) => types.includes(type);
    const [notes, pyqs, importantQuestions, answers] = await Promise.all([
      wants("note") ? deps.listNotes(ctx, scope, filters, candidateLimit) : Promise.resolve([]),
      wants("pyq") ? deps.listPyqs(ctx, scope, filters, candidateLimit) : Promise.resolve([]),
      wants("important-question") ? deps.listImportantQuestions(ctx, scope, filters, candidateLimit) : Promise.resolve([]),
      wants("answer") ? deps.listAnswers(ctx, subjects, filters, candidateLimit) : Promise.resolve([]),
    ]);

    const lookups = buildLookups(scopeFrom(ctx.profile), subjects);
    const all = sortAcademicSearchResults([
      ...(wants("subject") ? subjectResults(filters.normalizedQ, subjects, filters, lookups) : []),
      ...noteResults(filters.normalizedQ, notes, lookups),
      ...pyqResults(filters.normalizedQ, pyqs, lookups),
      ...importantQuestionResults(filters.normalizedQ, importantQuestions, lookups),
      ...answerResults(filters.normalizedQ, answers, lookups),
    ]);
    const offset = (filters.page - 1) * filters.pageSize;
    const results = all.slice(offset, offset + filters.pageSize);
    return {
      kind: "results",
      filters,
      subjectOptions,
      moduleOptions: moduleOptionsFor(subjectOptions, filters.subjectId),
      results,
      pageInfo: {
        page: filters.page,
        pageSize: filters.pageSize,
        hasMore: all.length > offset + filters.pageSize,
        windowCount: all.length,
      },
      message: results.length === 0 ? ACADEMIC_SEARCH_MESSAGES.noResults : null,
    };
  } catch {
    return emptyState("error", filters, subjectOptions, ACADEMIC_SEARCH_MESSAGES.unavailable);
  }
}

export { SEARCH_CANDIDATE_LIMIT };
