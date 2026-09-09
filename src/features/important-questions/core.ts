import "server-only";

import { createHash } from "node:crypto";

import { z, type ZodError } from "zod";

import {
  AIError,
  AIInputError,
  AIProvidersUnavailableError,
  generateImportantQuestions,
  IMPORTANT_QUESTIONS_PROMPT_VERSION,
  type ImportantQuestionsRequest,
  type SourceDocumentText,
} from "@/lib/ai";
import { getAiRuntime, type AiRuntime } from "@/lib/ai/factory";
import { getModule, getSubject, listBranches, listModules, listSchemes, listSemesters, listSubjectsWithModules } from "@/lib/data/academic";
import { listExtractionsByDocumentIds } from "@/lib/data/document-extractions";
import { listDocuments } from "@/lib/data/documents";
import {
  createGeneration,
  findCompletedGenerationByHash,
  getGenerationById,
  listGenerationsForSubject,
  markGenerationCompleted,
  markGenerationFailed,
  markGenerationProcessing,
} from "@/lib/data/important-question-generations";
import {
  createImportantQuestion,
  createImportantQuestions,
  deleteDraftImportantQuestions,
  getImportantQuestionById,
  listActiveQuestionsForSubject,
  listImportantQuestions,
  listPublishedQuestionsForProfile,
  setImportantQuestionsStatus,
  updateImportantQuestion,
  type StudentScope,
} from "@/lib/data/important-questions";
import type { DbClient } from "@/lib/data/types";
import { getProcessingLimits } from "@/lib/extraction";
import type { DocumentSourceWithScope, Module, PublicationStatus, Subject, SubjectWithModules } from "@/types";
import { EXAM_SESSION_LABELS, isAnalysisReady, type DocumentExtraction } from "@/types/document";
import type {
  ImportantQuestion,
  ImportantQuestionGeneration,
  ImportantQuestionWithScope,
  StudentImportantQuestion,
} from "@/types/important-question";

import { dedupeQuestions } from "./dedupe";
import { IMPORTANT_QUESTION_MESSAGES, type ImportantQuestionErrorCode } from "./errors";
import {
  bulkDeleteDraftsSchema,
  bulkStatusSchema,
  createImportantQuestionSchema,
  generateImportantQuestionsSchema,
  generationSourcesSchema,
  QUESTION_TRANSITIONS,
  questionIdSchema,
  studentQuestionFiltersSchema,
  updateImportantQuestionSchema,
  type CreateImportantQuestionInput,
} from "./schemas";

/**
 * Important Questions — framework-free core (Phase 11C).
 *
 * Admin functions receive an admin-verified, RLS-scoped context from the
 * server action (the action calls `requireAdminActor()`); the database
 * re-checks admin rights on every row. Student functions receive the
 * server-loaded profile scope and read only the student-safe view.
 * Nothing here returns provider errors, prompts, storage keys or AI
 * metadata to students.
 */

export interface AdminQuestionContext {
  user: { id: string };
  db: DbClient;
  runtime?: AiRuntime;
  log?: (event: string, details?: Record<string, unknown>) => void;
}

export interface StudentQuestionContext {
  db: DbClient;
  scope: StudentScope;
}

type Fail = { ok: false; code: ImportantQuestionErrorCode; message: string; fieldErrors?: Record<string, string> };

function fail(code: ImportantQuestionErrorCode, fieldErrors?: Record<string, string>, message?: string): Fail {
  return { ok: false, code, message: message ?? IMPORTANT_QUESTION_MESSAGES[code], ...(fieldErrors ? { fieldErrors } : {}) };
}

function toFieldErrors(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

// ----------------------------------------------------------- academic scope

interface ScopeInput {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjectId: string;
  moduleId?: string;
}

interface VerifiedScope {
  scheme: { id: string; name: string };
  branch: { id: string; name: string };
  semester: { id: string; number: number };
  subject: Subject;
  module: Module | null;
}

/**
 * Server-side academic verification (never trusts client ids): scheme and
 * branch exist and are active → semester belongs to the pair → subject is
 * active and belongs to scheme/branch/semester → module (if any) belongs to
 * the subject. Composite FKs re-check the same relationships on write.
 */
async function verifyScope(db: DbClient, sel: ScopeInput): Promise<{ ok: true; scope: VerifiedScope } | { ok: false; fieldErrors: Record<string, string> }> {
  const [schemes, branches, semesters, subject, module] = await Promise.all([
    listSchemes(db),
    listBranches(db),
    listSemesters(db, { schemeId: sel.schemeId, branchId: sel.branchId }),
    getSubject(db, sel.subjectId),
    sel.moduleId ? getModule(db, sel.moduleId) : Promise.resolve(null),
  ]);
  const errors: Record<string, string> = {};
  const scheme = schemes.find((s) => s.id === sel.schemeId && s.is_active);
  const branch = branches.find((b) => b.id === sel.branchId && b.is_active);
  const semester = semesters.find((s) => s.id === sel.semesterId);
  if (!scheme) errors.schemeId = "That scheme is not available.";
  if (!branch) errors.branchId = "That branch is not available.";
  if (!semester) errors.semesterId = "That semester does not belong to the selected scheme and branch.";
  const subjectOk =
    subject && subject.is_active && subject.scheme_id === sel.schemeId && subject.branch_id === sel.branchId && subject.semester_id === sel.semesterId;
  if (!subjectOk) errors.subjectId = "That subject does not belong to the selected semester.";
  if (sel.moduleId && (!module || module.subject_id !== sel.subjectId)) errors.moduleId = "That module does not belong to the selected subject.";
  if (Object.keys(errors).length || !scheme || !branch || !semester || !subject) return { ok: false, fieldErrors: errors };
  return { ok: true, scope: { scheme, branch, semester, subject, module: sel.moduleId ? module : null } };
}

// ---------------------------------------------------------------- manual

export type QuestionResult = { ok: true; question: ImportantQuestion } | Fail;

/** Manual creation. `source_type` is always `admin_manual`; AI columns stay null. */
export async function createQuestionForAdmin(ctx: AdminQuestionContext, raw: unknown): Promise<QuestionResult> {
  const parsed = createImportantQuestionSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  const input: CreateImportantQuestionInput = parsed.data;
  try {
    const scope = await verifyScope(ctx.db, input);
    if (!scope.ok) return fail("academic_mismatch", scope.fieldErrors);
    const question = await createImportantQuestion(ctx.db, {
      scheme_id: input.schemeId,
      branch_id: input.branchId,
      semester_id: input.semesterId,
      subject_id: input.subjectId,
      module_id: input.moduleId,
      question: input.question,
      marks: input.marks,
      priority: input.priority,
      source_type: "admin_manual",
      publication_status: input.publicationStatus,
      admin_notes: input.adminNotes ?? null,
      created_by: ctx.user.id,
    });
    ctx.log?.("important_question.created", { id: question.id, subjectId: input.subjectId, status: input.publicationStatus });
    return { ok: true, question };
  } catch (e) {
    ctx.log?.("important_question.create_failed", { error: describe(e) });
    return fail("unavailable");
  }
}

/** Edit text / marks / priority / module / notes / status of any question (manual or AI). */
export async function updateQuestionForAdmin(ctx: AdminQuestionContext, raw: unknown): Promise<QuestionResult> {
  const parsed = updateImportantQuestionSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  const input = parsed.data;
  try {
    const current = await getImportantQuestionById(ctx.db, input.id);
    if (!current) return fail("not_found");
    if (input.moduleId && input.moduleId !== current.module_id) {
      const targetModule = await getModule(ctx.db, input.moduleId);
      if (!targetModule || targetModule.subject_id !== current.subject_id) return fail("academic_mismatch", { moduleId: "That module does not belong to this question's subject." });
    }
    if (input.publicationStatus && input.publicationStatus !== current.publication_status) {
      if (!QUESTION_TRANSITIONS[current.publication_status].includes(input.publicationStatus)) return fail("invalid_transition");
    }
    const patch = {
      ...(input.question !== undefined ? { question: input.question } : {}),
      ...(input.marks !== undefined ? { marks: input.marks } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.moduleId !== undefined ? { module_id: input.moduleId } : {}),
      ...(input.adminNotes !== undefined ? { admin_notes: input.adminNotes } : {}),
      ...(input.publicationStatus !== undefined ? { publication_status: input.publicationStatus } : {}),
    };
    const question = Object.keys(patch).length ? await updateImportantQuestion(ctx.db, input.id, patch) : current;
    if (!question) return fail("not_found");
    ctx.log?.("important_question.updated", { id: input.id, fields: Object.keys(patch) });
    return { ok: true, question };
  } catch (e) {
    ctx.log?.("important_question.update_failed", { id: input.id, error: describe(e) });
    return fail("unavailable");
  }
}

export type BulkResult = { ok: true; updatedIds: string[]; skippedIds: string[] } | Fail;

/** Publish / archive / unpublish many questions; only rows in a valid "from" state change. */
export async function setQuestionsStatusForAdmin(ctx: AdminQuestionContext, raw: unknown): Promise<BulkResult> {
  const parsed = bulkStatusSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  const { ids, status } = parsed.data;
  const from = (Object.keys(QUESTION_TRANSITIONS) as PublicationStatus[]).filter((s) => QUESTION_TRANSITIONS[s].includes(status));
  try {
    const updatedIds = await setImportantQuestionsStatus(ctx.db, ids, status, from);
    const updated = new Set(updatedIds);
    ctx.log?.("important_question.status", { status, count: updatedIds.length });
    return { ok: true, updatedIds, skippedIds: ids.filter((id) => !updated.has(id)) };
  } catch (e) {
    ctx.log?.("important_question.status_failed", { error: describe(e) });
    return fail("unavailable");
  }
}

export const publishQuestionsForAdmin = (ctx: AdminQuestionContext, ids: unknown) => setQuestionsStatusForAdmin(ctx, { ids, status: "published" });
export const archiveQuestionsForAdmin = (ctx: AdminQuestionContext, ids: unknown) => setQuestionsStatusForAdmin(ctx, { ids, status: "archived" });
export const unpublishQuestionsForAdmin = (ctx: AdminQuestionContext, ids: unknown) => setQuestionsStatusForAdmin(ctx, { ids, status: "draft" });

export type DeleteResult = { ok: true; deletedIds: string[] } | Fail;

/** Discard DRAFT rows (e.g. unwanted AI output). Published/archived rows are never deleted. */
export async function deleteDraftQuestionsForAdmin(ctx: AdminQuestionContext, raw: unknown): Promise<DeleteResult> {
  const parsed = bulkDeleteDraftsSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  try {
    const deletedIds = await deleteDraftImportantQuestions(ctx.db, parsed.data.ids);
    ctx.log?.("important_question.deleted_drafts", { count: deletedIds.length });
    return { ok: true, deletedIds };
  } catch (e) {
    ctx.log?.("important_question.delete_failed", { error: describe(e) });
    return fail("unavailable");
  }
}

export async function getQuestionForAdmin(ctx: Pick<AdminQuestionContext, "db">, raw: unknown): Promise<{ ok: true; question: ImportantQuestionWithScope } | Fail> {
  const parsed = questionIdSchema.safeParse({ id: raw });
  if (!parsed.success) return fail("not_found");
  try {
    const question = await getImportantQuestionById(ctx.db, parsed.data.id);
    return question ? { ok: true, question } : fail("not_found");
  } catch {
    return fail("unavailable");
  }
}

// ------------------------------------------------------ generation: sources

export interface SourceDocumentOption {
  id: string;
  title: string;
  documentType: "syllabus" | "pyq";
  /** e.g. "Dec 2023 · VTU" */
  detail: string | null;
  semesterWide: boolean;
  ready: boolean;
  /** Why it is not ready (admin-facing). */
  notReadyReason: string | null;
  qualityScore: number | null;
  characterCount: number | null;
}

export interface GenerationSources {
  subject: { id: string; name: string; code: string | null };
  modules: { id: string; number: number; name: string }[];
  syllabus: SourceDocumentOption[];
  pyqs: SourceDocumentOption[];
  activeGeneration: ImportantQuestionGeneration | null;
  recentGenerations: ImportantQuestionGeneration[];
}

export type GenerationSourcesResult = { ok: true; sources: GenerationSources } | Fail;

function documentDetail(d: DocumentSourceWithScope): string | null {
  const parts: string[] = [];
  if (d.exam_session && d.exam_session !== "unknown") parts.push(EXAM_SESSION_LABELS[d.exam_session]);
  if (d.exam_year) parts.push(String(d.exam_year));
  const when = parts.join(" ");
  const bits = [when, d.source_name].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}

function notReadyReason(d: DocumentSourceWithScope, e: DocumentExtraction | undefined, minQuality: number): string | null {
  if (!d.analysis_enabled) return "Analysis disabled";
  if (d.processing_status !== "ready" || !e || e.extraction_status !== "completed") return d.processing_status === "failed" ? "Processing failed" : "Not processed";
  if ((e.text_quality_score ?? 0) < minQuality) return `Text quality ${e.text_quality_score ?? 0} below minimum ${minQuality}`;
  return null;
}

/**
 * Candidate documents for one subject: semester-wide + subject syllabi,
 * and the subject's PYQs — with AI readiness (Phase 11B rule). Archived
 * documents are excluded; drafts are included (an admin may analyse before
 * publishing to students).
 */
export async function loadGenerationSources(ctx: Pick<AdminQuestionContext, "db">, raw: unknown): Promise<GenerationSourcesResult> {
  const parsed = generationSourcesSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  const sel = parsed.data;
  try {
    const scope = await verifyScope(ctx.db, sel);
    if (!scope.ok) return fail("academic_mismatch", scope.fieldErrors);
    const [modules, semesterDocs, generations] = await Promise.all([
      listModules(ctx.db, { subjectId: sel.subjectId }),
      listDocuments(ctx.db, { schemeId: sel.schemeId, branchId: sel.branchId, semesterId: sel.semesterId }, { limit: 500 }),
      listGenerationsForSubject(ctx.db, sel.subjectId, 10),
    ]);
    const relevant = semesterDocs.filter(
      (d) =>
        d.publication_status !== "archived" &&
        ((d.document_type === "syllabus" && (d.subject_id === null || d.subject_id === sel.subjectId)) ||
          (d.document_type === "pyq" && d.subject_id === sel.subjectId))
    );
    const extractions = await listExtractionsByDocumentIds(ctx.db, relevant.map((d) => d.id));
    const minQuality = getProcessingLimits().minQualityScore;
    const toOption = (d: DocumentSourceWithScope): SourceDocumentOption => {
      const e = extractions.get(d.id);
      const ready = isAnalysisReady(d, e ?? null, minQuality);
      return {
        id: d.id,
        title: d.title,
        documentType: d.document_type === "syllabus" ? "syllabus" : "pyq",
        detail: documentDetail(d),
        semesterWide: d.subject_id === null,
        ready,
        notReadyReason: ready ? null : notReadyReason(d, e, minQuality),
        qualityScore: e?.text_quality_score ?? null,
        characterCount: e?.character_count ?? null,
      };
    };
    const bySortKey = (a: DocumentSourceWithScope, b: DocumentSourceWithScope) =>
      (b.exam_year ?? 0) - (a.exam_year ?? 0) || (a.created_at < b.created_at ? 1 : -1);
    return {
      ok: true,
      sources: {
        subject: { id: scope.scope.subject.id, name: scope.scope.subject.name, code: scope.scope.subject.code },
        modules: modules.map((m) => ({ id: m.id, number: m.number, name: m.name })),
        syllabus: relevant.filter((d) => d.document_type === "syllabus").sort(bySortKey).map(toOption),
        pyqs: relevant.filter((d) => d.document_type === "pyq").sort(bySortKey).map(toOption),
        activeGeneration: generations.find((g) => g.status === "pending" || g.status === "processing") ?? null,
        recentGenerations: generations,
      },
    };
  } catch (e) {
    return fail("unavailable", undefined, describeSafe(e));
  }
}

// ------------------------------------------------------- generation: run

/** Per-generation input budget (characters of source text sent to the model). */
export interface GenerationLimits {
  /** Total characters across all documents. Well inside every chain model's context. */
  maxTotalCharacters: number;
  /** Syllabus is preserved first: it gets up to this much before PYQs are considered. */
  maxSyllabusCharacters: number;
  /** Each PYQ is capped so one long paper cannot starve the others. */
  maxCharactersPerPaper: number;
}

export const GENERATION_LIMITS: GenerationLimits = { maxTotalCharacters: 120_000, maxSyllabusCharacters: 40_000, maxCharactersPerPaper: 20_000 };

export interface GenerationOutcome {
  generationId: string;
  questionCount: number;
  skippedDuplicateCount: number;
  analysisSummary: string | null;
  questions: ImportantQuestion[];
  modules: { id: string; number: number; name: string }[];
}

export type GenerateResult =
  | { ok: true; outcome: GenerationOutcome }
  | { ok: false; code: "identical_generation_exists"; message: string; existingGenerationId: string }
  | Fail;

export function computeInputHash(input: {
  subjectId: string;
  moduleIds: string[];
  syllabus: { id: string; version: string }[];
  pyqs: { id: string; version: string }[];
  promptVersion: string;
}): string {
  const canonical = JSON.stringify({
    subject: input.subjectId,
    modules: [...input.moduleIds].sort(),
    syllabus: [...input.syllabus].sort((a, b) => a.id.localeCompare(b.id)),
    pyqs: [...input.pyqs].sort((a, b) => a.id.localeCompare(b.id)),
    prompt: input.promptVersion,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Deterministic context budgeting: whole syllabus first (hard-capped),
 * then each paper capped per-paper and by the remaining total. Truncation
 * always happens at a line boundary and is marked in the text so the model
 * knows the source was cut. Metadata (labels) is always preserved.
 */
export function buildSourceTexts(
  syllabus: { label: string; text: string }[],
  papers: { label: string; text: string }[],
  limits: GenerationLimits = GENERATION_LIMITS
): { syllabus: SourceDocumentText[]; papers: SourceDocumentText[]; truncated: boolean } {
  let truncated = false;
  const cut = (text: string, max: number): string => {
    if (text.length <= max) return text;
    truncated = true;
    const head = text.slice(0, Math.max(0, max - 40));
    const nl = head.lastIndexOf("\n");
    return `${nl > max * 0.5 ? head.slice(0, nl) : head}\n[... truncated for length ...]`;
  };
  let remaining = limits.maxTotalCharacters;
  const perSyllabus = Math.floor(limits.maxSyllabusCharacters / Math.max(1, syllabus.length));
  const s = syllabus.map((d) => {
    const text = cut(d.text, Math.min(perSyllabus, remaining));
    remaining -= text.length;
    return { label: d.label, text };
  });
  const perPaper = Math.min(limits.maxCharactersPerPaper, Math.floor(Math.max(0, remaining) / Math.max(1, papers.length)));
  const p = papers.map((d) => {
    const text = cut(d.text, Math.max(200, Math.min(perPaper, remaining)));
    remaining -= text.length;
    return { label: d.label, text };
  });
  return { syllabus: s, papers: p, truncated };
}

function paperLabel(d: DocumentSourceWithScope): string {
  const detail = documentDetail(d);
  return `PYQ: ${d.title}${detail ? ` (${detail})` : ""}`;
}

/**
 * The full generation workflow (Part 17). Every step that can fail after
 * the run row exists marks the run `failed` with a safe code; questions are
 * inserted in a single statement and the run is only marked `completed`
 * after that insert succeeded. All generated rows start as DRAFT.
 */
export async function generateQuestionsForAdmin(ctx: AdminQuestionContext, raw: unknown): Promise<GenerateResult> {
  const parsed = generateImportantQuestionsSchema.safeParse(raw);
  if (!parsed.success) return fail("validation", toFieldErrors(parsed.error));
  const input = parsed.data;

  // 1–3. scope, subject, documents
  let scope: VerifiedScope;
  let modules: Module[];
  let docs: DocumentSourceWithScope[];
  let extractions: Map<string, DocumentExtraction>;
  try {
    const verified = await verifyScope(ctx.db, input);
    if (!verified.ok) return fail("academic_mismatch", verified.fieldErrors);
    scope = verified.scope;
    const ids = [...new Set([...input.syllabusDocumentIds, ...input.pyqDocumentIds])];
    [modules, docs] = await Promise.all([
      listModules(ctx.db, { subjectId: input.subjectId }),
      listDocuments(ctx.db, { schemeId: input.schemeId, branchId: input.branchId, semesterId: input.semesterId }, { limit: 500 }),
    ]);
    docs = docs.filter((d) => ids.includes(d.id));
    if (docs.length !== ids.length) return fail("document_scope_mismatch");
    extractions = await listExtractionsByDocumentIds(ctx.db, ids);
  } catch (e) {
    ctx.log?.("important_question.generate.load_failed", { error: describe(e) });
    return fail("unavailable");
  }
  if (modules.length === 0) return fail("academic_mismatch", { subjectId: "This subject has no modules." });

  const byId = new Map(docs.map((d) => [d.id, d]));
  const syllabusDocs = input.syllabusDocumentIds.map((id) => byId.get(id)!);
  const pyqDocs = input.pyqDocumentIds.map((id) => byId.get(id)!);
  // 5/6. type + scope of every selected document
  for (const d of syllabusDocs) {
    if (d.document_type !== "syllabus" || (d.subject_id !== null && d.subject_id !== input.subjectId) || d.publication_status === "archived") return fail("document_scope_mismatch");
  }
  for (const d of pyqDocs) {
    if (d.document_type !== "pyq" || d.subject_id !== input.subjectId || d.publication_status === "archived") return fail("document_scope_mismatch");
  }
  // 7–9. readiness
  const minQuality = getProcessingLimits().minQualityScore;
  const ready = (d: DocumentSourceWithScope) => isAnalysisReady(d, extractions.get(d.id) ?? null, minQuality);
  const readySyllabus = syllabusDocs.filter(ready);
  const readyPyqs = pyqDocs.filter(ready);
  if (readySyllabus.length === 0 && readyPyqs.length === 0) return fail("no_ready_documents");
  if (readySyllabus.length === 0) return fail("no_syllabus");
  if (readyPyqs.length === 0) return fail("no_pyqs");
  if (readySyllabus.length !== syllabusDocs.length || readyPyqs.length !== pyqDocs.length) return fail("no_ready_documents", undefined, "Some selected documents are not ready for analysis. Deselect them or process them first.");

  // 11. input hash + identical-generation check
  const version = (d: DocumentSourceWithScope) => extractions.get(d.id)!.source_sha256 ?? extractions.get(d.id)!.updated_at;
  const inputHash = computeInputHash({
    subjectId: input.subjectId,
    moduleIds: modules.map((m) => m.id),
    syllabus: readySyllabus.map((d) => ({ id: d.id, version: version(d) })),
    pyqs: readyPyqs.map((d) => ({ id: d.id, version: version(d) })),
    promptVersion: IMPORTANT_QUESTIONS_PROMPT_VERSION,
  });
  try {
    if (!input.force) {
      const existing = await findCompletedGenerationByHash(ctx.db, input.subjectId, inputHash);
      if (existing) {
        return { ok: false, code: "identical_generation_exists", message: IMPORTANT_QUESTION_MESSAGES.identical_generation_exists, existingGenerationId: existing.id };
      }
    }
  } catch (e) {
    ctx.log?.("important_question.generate.hash_lookup_failed", { error: describe(e) });
    return fail("unavailable");
  }

  // 4. create run (DB-level: one active run per subject) → 5. processing
  let run: ImportantQuestionGeneration | null;
  try {
    run = await createGeneration(ctx.db, {
      schemeId: input.schemeId,
      branchId: input.branchId,
      semesterId: input.semesterId,
      subjectId: input.subjectId,
      requestedBy: ctx.user.id,
      inputHash,
      promptVersion: IMPORTANT_QUESTIONS_PROMPT_VERSION,
      syllabusDocumentCount: readySyllabus.length,
      pyqDocumentCount: readyPyqs.length,
    });
  } catch (e) {
    ctx.log?.("important_question.generate.create_failed", { error: describe(e) });
    return fail("unavailable");
  }
  if (!run) return fail("already_generating");
  const generationId = run.id;
  const failRun = async (code: ImportantQuestionErrorCode, meta?: { modelProvider?: string | null; modelName?: string | null }, message?: string): Promise<Fail> => {
    try {
      await markGenerationFailed(ctx.db, generationId, code, meta);
    } catch (e) {
      ctx.log?.("important_question.generate.mark_failed_failed", { generationId, error: describe(e) });
    }
    return fail(code, undefined, message);
  };
  try {
    if (!(await markGenerationProcessing(ctx.db, generationId))) return failRun("already_generating");
  } catch (e) {
    ctx.log?.("important_question.generate.processing_failed", { generationId, error: describe(e) });
    return failRun("unavailable");
  }

  // 6–7. context
  const texts = buildSourceTexts(
    readySyllabus.map((d) => ({ label: d.subject_id === null ? `Syllabus (semester-wide): ${d.title}` : `Syllabus: ${d.title}`, text: extractions.get(d.id)!.extracted_text ?? "" })),
    readyPyqs.map((d) => ({ label: paperLabel(d), text: extractions.get(d.id)!.extracted_text ?? "" }))
  );
  const request: ImportantQuestionsRequest = {
    context: { scheme: scope.scheme.name, branch: scope.branch.name, semester: scope.semester.number, subject: scope.subject.name, subjectCode: scope.subject.code },
    modules: modules.map((m) => ({ number: m.number, title: m.name })),
    syllabus: texts.syllabus,
    papers: texts.papers,
  };

  // 8–9. AI call + schema validation (runner)
  let response: Awaited<ReturnType<typeof generateImportantQuestions>>;
  try {
    response = await generateImportantQuestions(request, ctx.runtime ?? getAiRuntime());
  } catch (e) {
    const code = mapAiError(e);
    ctx.log?.("important_question.generate.ai_failed", { generationId, code, error: describe(e) });
    return failRun(code);
  }
  const meta = { modelProvider: response.meta.provider, modelName: response.meta.model };

  // 10. module validation — every returned module number must exist for this subject
  const moduleByNumber = new Map(modules.map((m) => [m.number, m]));
  const candidates: { moduleId: string; question: string; marks: number | null; priority: ImportantQuestion["priority"]; confidence: number | null; evidence: string | null }[] = [];
  for (const block of response.data.modules) {
    const mod = moduleByNumber.get(block.module_number);
    if (!mod) {
      ctx.log?.("important_question.generate.invalid_module", { generationId, moduleNumber: block.module_number });
      return failRun("invalid_response", meta);
    }
    for (const q of block.questions) {
      candidates.push({ moduleId: mod.id, question: q.question, marks: q.marks, priority: q.priority, confidence: q.confidence, evidence: q.evidence ?? null });
    }
  }
  if (candidates.length === 0) return failRun("invalid_response", meta);

  // 11. dedupe (within output + against existing active questions of the subject)
  let existing: Awaited<ReturnType<typeof listActiveQuestionsForSubject>>;
  try {
    existing = await listActiveQuestionsForSubject(ctx.db, input.subjectId);
  } catch (e) {
    ctx.log?.("important_question.generate.existing_failed", { generationId, error: describe(e) });
    return failRun("unavailable", meta);
  }
  const deduped = dedupeQuestions(
    candidates.map((c) => ({ item: c, moduleId: c.moduleId, question: c.question })),
    existing.map((e) => ({ moduleId: e.module_id, question: e.question }))
  );
  if (deduped.kept.length === 0) {
    // Nothing new: the run is complete (not failed) but produced no rows.
    try {
      await markGenerationCompleted(ctx.db, generationId, { ...meta, questionCount: 0, skippedDuplicateCount: deduped.skipped.length, analysisSummary: response.data.analysis_summary });
    } catch (e) {
      ctx.log?.("important_question.generate.complete_failed", { generationId, error: describe(e) });
    }
    return fail("no_questions");
  }

  // 12–14. persist as DRAFT, then complete
  let questions: ImportantQuestion[];
  try {
    questions = await createImportantQuestions(
      ctx.db,
      deduped.kept.map((c) => ({
        scheme_id: input.schemeId,
        branch_id: input.branchId,
        semester_id: input.semesterId,
        subject_id: input.subjectId,
        module_id: c.moduleId,
        question: c.question,
        marks: c.marks,
        priority: c.priority,
        source_type: "ai_generated",
        generation_run_id: generationId,
        ai_confidence: c.confidence,
        evidence: c.evidence,
        publication_status: "draft",
        created_by: ctx.user.id,
      }))
    );
  } catch (e) {
    ctx.log?.("important_question.generate.persist_failed", { generationId, error: describe(e) });
    return failRun("generation_failed", meta);
  }
  try {
    const done = await markGenerationCompleted(ctx.db, generationId, {
      ...meta,
      questionCount: questions.length,
      skippedDuplicateCount: deduped.skipped.length,
      analysisSummary: response.data.analysis_summary,
    });
    if (!done) ctx.log?.("important_question.generate.complete_race", { generationId });
  } catch (e) {
    ctx.log?.("important_question.generate.complete_failed", { generationId, error: describe(e) });
  }
  ctx.log?.("important_question.generate.completed", { generationId, questions: questions.length, skipped: deduped.skipped.length, provider: meta.modelProvider, truncated: texts.truncated });
  return {
    ok: true,
    outcome: {
      generationId,
      questionCount: questions.length,
      skippedDuplicateCount: deduped.skipped.length,
      analysisSummary: response.data.analysis_summary,
      questions,
      modules: modules.map((m) => ({ id: m.id, number: m.number, name: m.name })),
    },
  };
}

export type GenerationReviewResult =
  | { ok: true; generation: ImportantQuestionGeneration; questions: ImportantQuestionWithScope[]; modules: { id: string; number: number; name: string }[]; subject: Subject | null }
  | Fail;

/** One generation with its questions, for the review page. */
export async function getGenerationForAdmin(ctx: Pick<AdminQuestionContext, "db">, raw: unknown): Promise<GenerationReviewResult> {
  const parsed = z.string().uuid().safeParse(raw);
  if (!parsed.success) return fail("not_found");
  try {
    const generation = await getGenerationById(ctx.db, parsed.data);
    if (!generation) return fail("not_found");
    const [questions, modules, subject] = await Promise.all([
      listImportantQuestions(ctx.db, { generationRunId: generation.id, limit: 500 }),
      listModules(ctx.db, { subjectId: generation.subject_id }),
      getSubject(ctx.db, generation.subject_id),
    ]);
    return { ok: true, generation, questions, modules: modules.map((m) => ({ id: m.id, number: m.number, name: m.name })), subject };
  } catch {
    return fail("unavailable");
  }
}

// --------------------------------------------------------------- student

export type StudentQuestionsResult = { ok: true; items: StudentImportantQuestion[] } | { ok: false; message: string };
export type StudentSubjectsResult = { ok: true; items: SubjectWithModules[] } | { ok: false; message: string };

export const STUDENT_QUESTION_MESSAGES = {
  invalid: "That request was not valid.",
  unavailable: "Important questions are temporarily unavailable. Please try again.",
} as const;

/**
 * Published questions in the student's own scope. Subject/module ids from
 * the client can only narrow; the view's predicate makes foreign ids
 * return nothing.
 */
export async function listMyImportantQuestions(ctx: StudentQuestionContext, raw: unknown = {}): Promise<StudentQuestionsResult> {
  const parsed = studentQuestionFiltersSchema.safeParse(raw ?? {});
  if (!parsed.success) return { ok: false, message: STUDENT_QUESTION_MESSAGES.invalid };
  try {
    const items = await listPublishedQuestionsForProfile(ctx.db, ctx.scope, parsed.data);
    return { ok: true, items };
  } catch {
    return { ok: false, message: STUDENT_QUESTION_MESSAGES.unavailable };
  }
}

/** The student's own subjects (with modules) — the only ids the filters may use. */
export async function listMySubjectsWithModules(ctx: StudentQuestionContext): Promise<StudentSubjectsResult> {
  if (!ctx.scope.semester_id) return { ok: true, items: [] };
  try {
    const items = await listSubjectsWithModules(ctx.db, { semesterId: ctx.scope.semester_id });
    return { ok: true, items: items.filter((s) => s.is_active && s.scheme_id === ctx.scope.scheme_id && s.branch_id === ctx.scope.branch_id) };
  } catch {
    return { ok: false, message: STUDENT_QUESTION_MESSAGES.unavailable };
  }
}

// --------------------------------------------------------------- helpers

function mapAiError(err: unknown): ImportantQuestionErrorCode {
  if (err instanceof AIInputError) return "invalid_response";
  if (err instanceof AIProvidersUnavailableError) {
    if (err.attempts.length > 0 && err.attempts.every((a) => a.kind === "timeout")) return "ai_timeout";
    if (err.attempts.length > 0 && err.attempts.every((a) => a.kind === "response")) return "invalid_response";
    return "generation_failed";
  }
  if (err instanceof AIError) {
    switch (err.kind) {
      case "timeout":
        return "ai_timeout";
      case "response":
        return "invalid_response";
      case "configuration":
        return "ai_config";
      default:
        return "generation_failed";
    }
  }
  return "generation_failed";
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : String(err).slice(0, 200);
}

function describeSafe(_err: unknown): string {
  void _err;
  return IMPORTANT_QUESTION_MESSAGES.unavailable;
}
