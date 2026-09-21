import "server-only";

import { z } from "zod";

import { listBranches } from "@/lib/data/academic";
import {
  getPublishedPyqFile,
  getStudentPyqFileStorageKey,
  listPublishedPyqCollections,
  listPublishedPyqFiles,
  listPyqFilterCounts,
  listRelatedPublishedPyqFiles,
  type StudentPyqFilters,
} from "@/lib/data/pyqs";
import { type DbClient } from "@/lib/data/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { Branch, PyqFilterCount, StudentPyqCollection, StudentPyqFile } from "@/types";

import { PYQ_EXAM_SESSION_LABELS, studentPyqQuerySchema } from "./schemas";

export const PYQ_STUDENT_MESSAGES = {
  unavailable: "The PYQ library is temporarily unavailable. Please try again.",
  notFound: "That question paper is not available.",
  invalidFilters: "Some PYQ filters are invalid or do not belong together.",
  storageUnavailable: "File storage is temporarily unavailable. Please try again.",
} as const;

export const PYQ_STUDENT_URL_TTL_SECONDS = 300;
export const PYQ_PAGE_SIZE = 24;
export const PYQ_COLLECTION_PREVIEW_LIMIT = 12;
export const PYQ_RELATED_LIMIT = 6;

export interface StudentPyqContext {
  db: DbClient;
  storage: DocumentStorage | null;
}

export interface PyqFacetCount {
  value: string;
  label: string;
  count: number;
}

export interface PyqFacetCounts {
  branches: PyqFacetCount[];
  years: PyqFacetCount[];
  sessions: PyqFacetCount[];
  schemes: PyqFacetCount[];
  semesters: PyqFacetCount[];
  subjects: PyqFacetCount[];
}

export interface PyqEmptyState {
  title: string;
  description: string;
  suggestions: string[];
}

export interface PyqLibraryState {
  ok: true;
  filters: Required<Pick<StudentPyqFilters, "branchId">> & StudentPyqFilters & { page: number; selectedPaperId: string | null };
  branches: Branch[];
  counts: PyqFacetCounts;
  collections: StudentPyqCollection[];
  collectionTotal: number;
  files: StudentPyqFile[];
  fileTotal: number;
  selectedFile: StudentPyqFile | null;
  relatedFiles: StudentPyqFile[];
  emptyState: PyqEmptyState | null;
  schemeOptions: { id: string; name: string; year: number | null }[];
  semesterOptions: { id: string; number: number; scheme_id: string; scheme_name: string | null }[];
  subjectOptions: { id: string; name: string; code: string | null; semester_id: string }[];
}

export type PyqLibraryResult = PyqLibraryState | { ok: false; message: string; branches: Branch[] };
export type StudentPyqUrlResult = { ok: true; url: string } | { ok: false; message: string };

function first(value: unknown): string | undefined {
  if (Array.isArray(value)) return typeof value[0] === "string" ? value[0] : undefined;
  return typeof value === "string" ? value : undefined;
}

function searchToObject(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["branch", "year", "session", "scheme", "semester", "subject", "code", "collection", "paper", "page"]) {
    const v = first(raw[key]);
    if (v) out[key] = v;
  }
  return out;
}

async function rowExists(db: DbClient, table: "branches" | "schemes" | "semesters" | "subjects", id: string) {
  const { data, error } = await db.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Record<string, unknown> | null;
}

async function studentCollectionExists(db: DbClient, id: string) {
  const { data, error } = await db.from("student_pyq_collections").select("id,branch_id").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as { id: string; branch_id: string } | null;
}

function toCounts(rows: PyqFilterCount[]): PyqFacetCounts {
  const byFacet = (facet: string) => rows
    .filter((row) => row.facet === facet)
    .map((row) => ({ value: row.value, label: facet === "session" ? pyqSessionLabel(row.value) : row.label, count: row.count }))
    .sort((a, b) => facet === "year" ? Number(b.value) - Number(a.value) : a.label.localeCompare(b.label));
  return {
    branches: byFacet("branch"),
    years: byFacet("year"),
    sessions: byFacet("session"),
    schemes: byFacet("scheme"),
    semesters: byFacet("semester"),
    subjects: byFacet("subject"),
  };
}

function fileMatchesFilters(file: StudentPyqFile, filters: StudentPyqFilters): boolean {
  return (!filters.collectionId || file.collection_id === filters.collectionId)
    && (!filters.branchId || file.branch_id === filters.branchId)
    && (!filters.examYear || file.exam_year === filters.examYear)
    && (!filters.examSession || file.exam_session === filters.examSession)
    && (!filters.schemeId || file.scheme_id === filters.schemeId)
    && (!filters.semesterId || file.semester_id === filters.semesterId)
    && (!filters.subjectId || file.subject_id === filters.subjectId)
    && (!filters.subjectCode || file.subject_code?.toUpperCase() === filters.subjectCode.toUpperCase());
}

export async function loadPyqLibrary(
  ctx: StudentPyqContext,
  rawSearchParams: Record<string, unknown>,
  options: { defaultBranchId: string | null }
): Promise<PyqLibraryResult> {
  let branches: Branch[] = [];
  try {
    branches = await listBranches(ctx.db);
  } catch {
    return { ok: false, message: PYQ_STUDENT_MESSAGES.unavailable, branches: [] };
  }

  const parsed = studentPyqQuerySchema.safeParse(searchToObject(rawSearchParams));
  if (!parsed.success) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };

  const selectedBranchId = parsed.data.branch ?? options.defaultBranchId ?? branches[0]?.id ?? null;
  if (!selectedBranchId) return { ok: false, message: "No active branch is available yet.", branches };

  try {
    const branch = await rowExists(ctx.db, "branches", selectedBranchId);
    if (!branch || branch.is_active !== true) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };

    if (parsed.data.scheme) {
      const scheme = await rowExists(ctx.db, "schemes", parsed.data.scheme);
      if (!scheme || scheme.is_active !== true) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
    }
    if (parsed.data.semester) {
      const semester = await rowExists(ctx.db, "semesters", parsed.data.semester);
      if (!semester || semester.is_active !== true || semester.branch_id !== selectedBranchId) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
      if (parsed.data.scheme && semester.scheme_id !== parsed.data.scheme) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
    }
    if (parsed.data.subject) {
      const subject = await rowExists(ctx.db, "subjects", parsed.data.subject);
      if (!subject || subject.is_active !== true || subject.branch_id !== selectedBranchId) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
      if (parsed.data.scheme && subject.scheme_id !== parsed.data.scheme) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
      if (parsed.data.semester && subject.semester_id !== parsed.data.semester) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
    }
    if (parsed.data.collection) {
      const collection = await studentCollectionExists(ctx.db, parsed.data.collection);
      if (!collection || collection.branch_id !== selectedBranchId) return { ok: false, message: PYQ_STUDENT_MESSAGES.invalidFilters, branches };
    }
  } catch {
    return { ok: false, message: PYQ_STUDENT_MESSAGES.unavailable, branches };
  }

  const page = parsed.data.page ?? 1;
  const offset = (page - 1) * PYQ_PAGE_SIZE;
  const filters: PyqLibraryState["filters"] = {
    branchId: selectedBranchId,
    examYear: parsed.data.year ?? null,
    examSession: parsed.data.session ?? null,
    schemeId: parsed.data.scheme ?? null,
    semesterId: parsed.data.semester ?? null,
    subjectId: parsed.data.subject ?? null,
    subjectCode: parsed.data.code?.trim().toUpperCase() || null,
    collectionId: parsed.data.collection ?? null,
    selectedPaperId: parsed.data.paper ?? null,
    page,
  };

  try {
    const [collections, files, counts, schemeOptions, semesterOptions, subjectOptions] = await Promise.all([
      listPublishedPyqCollections(ctx.db, filters, { offset: 0, limit: PYQ_COLLECTION_PREVIEW_LIMIT }),
      listPublishedPyqFiles(ctx.db, filters, { offset, limit: PYQ_PAGE_SIZE }),
      listPyqFilterCounts(ctx.db, filters),
      loadSchemeOptions(ctx.db, selectedBranchId),
      loadSemesterOptions(ctx.db, selectedBranchId, filters.schemeId),
      loadSubjectOptions(ctx.db, { branchId: selectedBranchId, semesterId: filters.semesterId, schemeId: filters.schemeId, subjectId: filters.subjectId }),
    ]);

    let selectedFile: StudentPyqFile | null = null;
    let relatedFiles: StudentPyqFile[] = [];
    if (filters.selectedPaperId) {
      selectedFile = await getPublishedPyqFile(ctx.db, filters.selectedPaperId);
      if (selectedFile && fileMatchesFilters(selectedFile, filters)) {
        relatedFiles = await listRelatedPublishedPyqFiles(ctx.db, selectedFile, PYQ_RELATED_LIMIT);
      } else {
        selectedFile = null;
      }
    }

    const state: PyqLibraryState = {
      ok: true,
      filters,
      branches,
      counts: toCounts(counts),
      collections: collections.items,
      collectionTotal: collections.total,
      files: files.items,
      fileTotal: files.total,
      selectedFile,
      relatedFiles,
      emptyState: null,
      schemeOptions,
      semesterOptions,
      subjectOptions,
    };
    return { ...state, emptyState: buildPyqEmptyState(state) };
  } catch {
    return { ok: false, message: PYQ_STUDENT_MESSAGES.unavailable, branches };
  }
}

async function loadSchemeOptions(db: DbClient, branchId: string): Promise<PyqLibraryState["schemeOptions"]> {
  const { data, error } = await db
    .from("semesters")
    .select("scheme:schemes(id,name,year,is_active)")
    .eq("branch_id", branchId)
    .eq("is_active", true)
    .order("number");
  if (error) throw error;
  const seen = new Map<string, { id: string; name: string; year: number | null }>();
  for (const row of data ?? []) {
    const scheme = (row as { scheme?: { id: string; name: string; year: number | null; is_active?: boolean } | null }).scheme;
    if (scheme && scheme.is_active !== false) seen.set(scheme.id, { id: scheme.id, name: scheme.name, year: scheme.year });
  }
  return [...seen.values()].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name));
}

async function loadSemesterOptions(db: DbClient, branchId: string, schemeId?: string | null): Promise<PyqLibraryState["semesterOptions"]> {
  let query = db
    .from("semesters")
    .select("id,number,scheme_id,scheme:schemes(name)")
    .eq("branch_id", branchId)
    .eq("is_active", true);
  if (schemeId) query = query.eq("scheme_id", schemeId);
  const { data, error } = await query.order("number");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    number: row.number,
    scheme_id: row.scheme_id,
    scheme_name: (row as { scheme?: { name?: string } | null }).scheme?.name ?? null,
  }));
}

async function loadSubjectOptions(
  db: DbClient,
  filters: { branchId: string; semesterId?: string | null; schemeId?: string | null; subjectId?: string | null }
): Promise<PyqLibraryState["subjectOptions"]> {
  let query = db
    .from("subjects")
    .select("id,name,code,semester_id")
    .eq("branch_id", filters.branchId)
    .eq("is_active", true);
  if (filters.semesterId) query = query.eq("semester_id", filters.semesterId);
  if (filters.schemeId) query = query.eq("scheme_id", filters.schemeId);
  // Without a semester/scheme selection, keep the selector bounded. A subject
  // deep-link remains valid because the active subject id is still loaded.
  if (!filters.semesterId && !filters.schemeId && filters.subjectId) query = query.eq("id", filters.subjectId);
  if (!filters.semesterId && !filters.schemeId && !filters.subjectId) return [];
  const { data, error } = await query.order("code", { nullsFirst: false }).order("name").limit(200);
  if (error) throw error;
  return data ?? [];
}

export function buildPyqEmptyState(state: Pick<PyqLibraryState, "fileTotal" | "filters">): PyqEmptyState | null {
  if (state.fileTotal > 0) return null;
  const f = state.filters;
  if (f.subjectId || f.semesterId || f.schemeId || f.subjectCode) {
    return {
      title: "No papers match those academic filters",
      description: "This branch/year/session may have valid unclassified PYQs, or the uploaded papers may not be tagged to that scheme, semester or subject yet.",
      suggestions: ["Clear Scheme, Semester, Subject or Subject code.", "Keep Branch/Year/Session selected to find unclassified papers."],
    };
  }
  if (f.examSession) {
    return {
      title: "No papers for this exam session",
      description: `There are no published PYQs for ${pyqSessionLabel(f.examSession)}${f.examYear ? ` ${f.examYear}` : ""} with the current branch filter.`,
      suggestions: ["Choose another exam session.", "Clear the year filter to see all sessions."],
    };
  }
  if (f.examYear) {
    return {
      title: "No papers for this exam year",
      description: `There are no published PYQs for ${f.examYear} with the current branch filter.`,
      suggestions: ["Choose another year.", "Clear the year filter to see all available papers."],
    };
  }
  return {
    title: "No PYQs available yet",
    description: "There are no published question papers for this branch yet.",
    suggestions: ["Try another branch.", "Check again after admins publish PYQ collections."],
  };
}

export async function getMyPyqFileUrl(
  ctx: StudentPyqContext,
  id: unknown,
  options: { disposition?: "inline" | "download" } = {}
): Promise<StudentPyqUrlResult> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: PYQ_STUDENT_MESSAGES.notFound };
  try {
    const visible = await getPublishedPyqFile(ctx.db, parsed.data);
    if (!visible) return { ok: false, message: PYQ_STUDENT_MESSAGES.notFound };
    const key = await getStudentPyqFileStorageKey(ctx.db, parsed.data);
    if (!key) return { ok: false, message: PYQ_STUDENT_MESSAGES.notFound };
    if (!ctx.storage) return { ok: false, message: PYQ_STUDENT_MESSAGES.storageUnavailable };
    const url = await ctx.storage.getDocumentUrl(key, {
      expiresInSeconds: PYQ_STUDENT_URL_TTL_SECONDS,
      downloadAs: options.disposition === "download" ? pyqDownloadFilename(visible) : undefined,
    });
    return url ? { ok: true, url } : { ok: false, message: PYQ_STUDENT_MESSAGES.storageUnavailable };
  } catch {
    return { ok: false, message: PYQ_STUDENT_MESSAGES.unavailable };
  }
}

export function pyqDownloadFilename(file: Pick<StudentPyqFile, "title" | "subject_code" | "original_filename">): string {
  const base = (file.title ?? file.subject_code ?? file.original_filename.replace(/\.pdf$/i, ""))
    .replace(/[^\w\s.-]+/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100) || "question-paper";
  return `${base}.pdf`;
}

export function pyqSessionLabel(session: string): string {
  return session in PYQ_EXAM_SESSION_LABELS ? PYQ_EXAM_SESSION_LABELS[session as keyof typeof PYQ_EXAM_SESSION_LABELS] : session;
}

export function pyqHref(filters: StudentPyqFilters & { selectedPaperId?: string | null; page?: number | null } = {}): string {
  const p = new URLSearchParams();
  if (filters.branchId) p.set("branch", filters.branchId);
  if (filters.examYear) p.set("year", String(filters.examYear));
  if (filters.examSession) p.set("session", filters.examSession);
  if (filters.schemeId) p.set("scheme", filters.schemeId);
  if (filters.semesterId) p.set("semester", filters.semesterId);
  if (filters.subjectId) p.set("subject", filters.subjectId);
  if (filters.subjectCode) p.set("code", filters.subjectCode);
  if (filters.collectionId) p.set("collection", filters.collectionId);
  if (filters.selectedPaperId) p.set("paper", filters.selectedPaperId);
  if (filters.page && filters.page > 1) p.set("page", String(filters.page));
  const qs = p.toString();
  return qs ? `/pyqs?${qs}` : "/pyqs";
}

export async function resolveContextualPyqHref(
  db: DbClient,
  params: { branchId: string | null; semesterId?: string | null; subjectId?: string | null }
): Promise<string> {
  if (!params.branchId) return "/pyqs";
  try {
    // One publication-aware counts call is enough to decide the richest safe deep-link,
    // avoiding repeated per-link count queries on Student Corner / Exam Prep pages.
    const counts = await listPyqFilterCounts(db, { branchId: params.branchId });
    const hasPublishedBranchPyqs = counts.some((row) => row.facet === "branch" && row.value === params.branchId && row.count > 0);
    if (!hasPublishedBranchPyqs) return "/pyqs";
    if (params.subjectId && counts.some((row) => row.facet === "subject" && row.value === params.subjectId && row.count > 0)) {
      return pyqHref({ branchId: params.branchId, semesterId: params.semesterId ?? null, subjectId: params.subjectId });
    }
    if (params.semesterId && counts.some((row) => row.facet === "semester" && row.value === params.semesterId && row.count > 0)) {
      return pyqHref({ branchId: params.branchId, semesterId: params.semesterId });
    }
    return pyqHref({ branchId: params.branchId });
  } catch {
    return "/pyqs";
  }
}
