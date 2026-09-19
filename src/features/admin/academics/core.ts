import {
  type AcademicDependent,
  type AcademicEntityKind,
  createBranch,
  createModule,
  createScheme,
  createSemester,
  createSubject,
  deleteAcademicEntity,
  getBranch,
  getScheme,
  getSemester,
  getSubject,
  listAcademicDependents,
  listModulesForAdmin,
  nextModuleNumber,
  reorderModules,
  updateBranch,
  updateModule,
  updateScheme,
  updateSemester,
  updateSubject,
} from "@/lib/data/academic";
import { DataError, type DbClient, FOREIGN_KEY_VIOLATION, UNIQUE_VIOLATION } from "@/lib/data/types";
import type { Branch, Module, Scheme, Semester, Subject } from "@/types";

import {
  academicEntitySchema,
  archiveSchema,
  type CatalogFieldErrors,
  createBranchSchema,
  createModuleSchema,
  createSchemeSchema,
  createSemesterSchema,
  createSubjectSchema,
  reorderModulesSchema,
  toCatalogFieldErrors,
  updateBranchSchema,
  updateModuleSchema,
  updateSchemeSchema,
  updateSemesterSchema,
  updateSubjectSchema,
} from "./schemas";

/**
 * Academic Catalog admin core (Phase 32) — framework-free so it runs against
 * the real migrations in tests with an injected `DbClient`.
 *
 * Callers (server actions) have ALREADY proven the actor is an admin via
 * `requireAdminActor()`; the database RE-checks via the Phase 32 admin-only
 * RLS policies, so a non-admin client here still writes nothing. This core
 * adds friendly validation + relationship integrity on top:
 *
 *   - Zod shape / range / format validation (field errors);
 *   - parent existence + parent active-state checks (never attach a child to a
 *     missing or archived parent);
 *   - hierarchy proofs (semester ∈ scheme+branch, subject ∈ semester,
 *     module ∈ subject) — mirrored by DB composite FKs;
 *   - unique-violation mapping to a friendly field message.
 *
 * There is no destructive delete: entities are archived (is_active = false).
 */

export const CATALOG_MESSAGES = {
  unavailable: "The academic catalog is temporarily unavailable. Please try again.",
  saveFailed: "We couldn't save this change. Please try again.",
  notFound: "That item no longer exists.",
  inactiveParent: "The parent entity is archived. Restore it before adding or changing children.",
  duplicateScheme: "A scheme with this name already exists.",
  duplicateBranchCode: "A branch with this code already exists.",
  duplicateSemester: "This semester number already exists for the selected scheme and branch.",
  duplicateSubjectName: "A subject with this name already exists in this semester.",
  duplicateSubjectCode: "A subject with this code already exists in this semester.",
  duplicateModule: "A module with this number already exists in this subject.",
  badScheme: "The selected scheme is not available.",
  badBranch: "The selected branch is not available.",
  badSemester: "The selected semester is not available.",
  badSubject: "The selected subject is not available.",
  deleteBlocked:
    "This item has records that depend on it, so it can't be deleted. Archive it instead to hide it from students while keeping history intact.",
  deleteFailed: "We couldn't delete this item. Please try again.",
  deleteGone: "That item no longer exists.",
} as const;

export type CatalogResult<T> =
  | { ok: true; item: T }
  | { ok: false; message?: string; fieldErrors?: CatalogFieldErrors };

export type CatalogVoid = { ok: true } | { ok: false; message?: string; fieldErrors?: CatalogFieldErrors };

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

/**
 * Safe server-side diagnostic for a swallowed catalog write/read failure.
 * Academic rows carry no secrets, so the DB SQLSTATE code + message are safe to
 * log and are exactly what identifies the real cause (RLS denial `42501`,
 * missing column `42703`, undefined table `42P01`, check/FK violation, etc.).
 * The student/admin still sees only the friendly message.
 */
function logCatalogError(op: string, err: unknown): void {
  const detail = err instanceof DataError
    ? { code: err.code ?? null, message: err.message.slice(0, 300) }
    : { error: (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300) };
  console.error(`[academics] ${op}`, detail);
}
function fieldFail(fieldErrors: CatalogFieldErrors): { ok: false; fieldErrors: CatalogFieldErrors } {
  return { ok: false, fieldErrors };
}

/**
 * Shared write-failure mapping: log the real (secret-free) cause, then return a
 * friendly duplicate field message when it was a unique-constraint violation,
 * otherwise the generic save-failed message.
 */
function saveError(op: string, err: unknown): { ok: false; message?: string; fieldErrors?: CatalogFieldErrors } {
  logCatalogError(op, err);
  const dup = uniqueMessage(err);
  return dup ? fieldFail(dup) : fail(CATALOG_MESSAGES.saveFailed);
}

/** Map a unique-constraint DataError to a friendly field message, else null. */
function uniqueMessage(err: unknown): CatalogFieldErrors | null {
  if (!(err instanceof DataError) || err.code !== UNIQUE_VIOLATION) return null;
  const m = err.message.toLowerCase();
  if (m.includes("schemes_name")) return { name: CATALOG_MESSAGES.duplicateScheme };
  if (m.includes("branches_code")) return { code: CATALOG_MESSAGES.duplicateBranchCode };
  if (m.includes("semesters_scheme_branch_number")) return { number: CATALOG_MESSAGES.duplicateSemester };
  if (m.includes("subjects_semester_code")) return { code: CATALOG_MESSAGES.duplicateSubjectCode };
  if (m.includes("subjects_semester_name")) return { name: CATALOG_MESSAGES.duplicateSubjectName };
  if (m.includes("modules_subject_number")) return { number: CATALOG_MESSAGES.duplicateModule };
  return { form: "That value must be unique." };
}

// ===========================================================================
// Schemes
// ===========================================================================

export async function createSchemeForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Scheme>> {
  const parsed = createSchemeSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    return { ok: true, item: await createScheme(db, { name: parsed.data.name, year: parsed.data.year ?? null, isActive: parsed.data.isActive }) };
  } catch (err) {
    return saveError("createSchemeForAdmin", err);
  }
}

export async function updateSchemeForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Scheme>> {
  const parsed = updateSchemeSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    const item = await updateScheme(db, parsed.data.id, {
      name: parsed.data.name,
      year: parsed.data.year ?? null,
      is_active: parsed.data.isActive,
    });
    return item ? { ok: true, item } : fail(CATALOG_MESSAGES.notFound);
  } catch (err) {
    return saveError("updateSchemeForAdmin", err);
  }
}

// ===========================================================================
// Branches
// ===========================================================================

export async function createBranchForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Branch>> {
  const parsed = createBranchSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    return { ok: true, item: await createBranch(db, parsed.data) };
  } catch (err) {
    return saveError("createBranchForAdmin", err);
  }
}

export async function updateBranchForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Branch>> {
  const parsed = updateBranchSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    const item = await updateBranch(db, parsed.data.id, {
      name: parsed.data.name,
      code: parsed.data.code,
      is_active: parsed.data.isActive,
    });
    return item ? { ok: true, item } : fail(CATALOG_MESSAGES.notFound);
  } catch (err) {
    return saveError("updateBranchForAdmin", err);
  }
}

// ===========================================================================
// Semesters
// ===========================================================================

export async function createSemesterForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Semester>> {
  const parsed = createSemesterSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  // Parents must exist and be active before we attach a semester.
  let scheme: Scheme | null;
  let branch: Branch | null;
  try {
    [scheme, branch] = await Promise.all([getScheme(db, parsed.data.schemeId), getBranch(db, parsed.data.branchId)]);
  } catch (err) {
    logCatalogError("createSemesterForAdmin.parentLookup", err);
    return fail(CATALOG_MESSAGES.unavailable);
  }
  if (!scheme) return fieldFail({ schemeId: CATALOG_MESSAGES.badScheme });
  if (!branch) return fieldFail({ branchId: CATALOG_MESSAGES.badBranch });
  if (!scheme.is_active || !branch.is_active) return fail(CATALOG_MESSAGES.inactiveParent);
  try {
    return { ok: true, item: await createSemester(db, parsed.data) };
  } catch (err) {
    return saveError("createSemesterForAdmin", err);
  }
}

export async function updateSemesterForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Semester>> {
  const parsed = updateSemesterSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    const item = await updateSemester(db, parsed.data.id, { number: parsed.data.number, is_active: parsed.data.isActive });
    return item ? { ok: true, item } : fail(CATALOG_MESSAGES.notFound);
  } catch (err) {
    return saveError("updateSemesterForAdmin", err);
  }
}

// ===========================================================================
// Subjects
// ===========================================================================

export async function createSubjectForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Subject>> {
  const parsed = createSubjectSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  // Semester must exist, be active, and belong to the chosen scheme+branch.
  let semester: Semester | null;
  try {
    semester = await getSemester(db, parsed.data.semesterId);
  } catch (err) {
    logCatalogError("createSubjectForAdmin.parentLookup", err);
    return fail(CATALOG_MESSAGES.unavailable);
  }
  if (!semester || semester.scheme_id !== parsed.data.schemeId || semester.branch_id !== parsed.data.branchId) {
    return fieldFail({ semesterId: CATALOG_MESSAGES.badSemester });
  }
  if (!semester.is_active) return fail(CATALOG_MESSAGES.inactiveParent);
  try {
    return {
      ok: true,
      item: await createSubject(db, {
        schemeId: parsed.data.schemeId,
        branchId: parsed.data.branchId,
        semesterId: parsed.data.semesterId,
        name: parsed.data.name,
        code: parsed.data.code ?? null,
        credits: parsed.data.credits ?? null,
        isActive: parsed.data.isActive,
      }),
    };
  } catch (err) {
    return saveError("createSubjectForAdmin", err);
  }
}

export async function updateSubjectForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Subject>> {
  const parsed = updateSubjectSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    const item = await updateSubject(db, parsed.data.id, {
      name: parsed.data.name,
      code: parsed.data.code ?? null,
      credits: parsed.data.credits ?? null,
      is_active: parsed.data.isActive,
    });
    return item ? { ok: true, item } : fail(CATALOG_MESSAGES.notFound);
  } catch (err) {
    return saveError("updateSubjectForAdmin", err);
  }
}

// ===========================================================================
// Modules
// ===========================================================================

export async function createModuleForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Module>> {
  const parsed = createModuleSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  let subject: Subject | null;
  try {
    subject = await getSubject(db, parsed.data.subjectId);
  } catch (err) {
    logCatalogError("createModuleForAdmin.parentLookup", err);
    return fail(CATALOG_MESSAGES.unavailable);
  }
  if (!subject) return fieldFail({ subjectId: CATALOG_MESSAGES.badSubject });
  if (!subject.is_active) return fail(CATALOG_MESSAGES.inactiveParent);
  try {
    return { ok: true, item: await createModule(db, parsed.data) };
  } catch (err) {
    return saveError("createModuleForAdmin", err);
  }
}

export async function updateModuleForAdmin(db: DbClient, raw: unknown): Promise<CatalogResult<Module>> {
  const parsed = updateModuleSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    const item = await updateModule(db, parsed.data.id, { name: parsed.data.name, number: parsed.data.number, is_active: parsed.data.isActive });
    return item ? { ok: true, item } : fail(CATALOG_MESSAGES.notFound);
  } catch (err) {
    return saveError("updateModuleForAdmin", err);
  }
}

export async function reorderModulesForAdmin(db: DbClient, raw: unknown): Promise<CatalogVoid> {
  const parsed = reorderModulesSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  // The submitted set must be exactly the subject's current modules (the RPC
  // also enforces this transactionally; we pre-check for a friendly message).
  let current: Module[];
  try {
    current = await listModulesForAdmin(db, { subjectId: parsed.data.subjectId });
  } catch (err) {
    logCatalogError("reorderModulesForAdmin.parentLookup", err);
    return fail(CATALOG_MESSAGES.unavailable);
  }
  const currentIds = new Set(current.map((m) => m.id));
  const submitted = parsed.data.orderedIds;
  const submittedSet = new Set(submitted);
  if (submitted.length !== current.length || submittedSet.size !== submitted.length || ![...currentIds].every((id) => submittedSet.has(id))) {
    return fail("The module order didn't match this subject's modules. Reload and try again.");
  }
  try {
    await reorderModules(db, parsed.data.subjectId, submitted);
    return { ok: true };
  } catch {
    return fail(CATALOG_MESSAGES.saveFailed);
  }
}

/** Archive / restore any entity by toggling is_active (thin wrappers). */
export async function setSchemeActive(db: DbClient, raw: unknown): Promise<CatalogResult<Scheme>> {
  const parsed = archiveSchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  const item = await updateScheme(db, parsed.data.id, { is_active: parsed.data.isActive }).catch(() => null);
  return item ? { ok: true, item } : fail(CATALOG_MESSAGES.saveFailed);
}

// ===========================================================================
// Delete (dependency-aware). Archive stays the primary path — see
// docs/ACADEMIC-CATALOG-DELETE.md. A delete is only attempted when there are
// zero dependents; the DB function re-checks transactionally regardless.
// ===========================================================================

export type CatalogDependents =
  | { ok: true; deletable: boolean; dependents: AcademicDependent[] }
  | { ok: false; message: string };

/** Live dependency counts for a catalog entity (real DB counts, never cached). */
export async function getEntityDependentsForAdmin(db: DbClient, raw: unknown): Promise<CatalogDependents> {
  const parsed = academicEntitySchema.safeParse(raw);
  if (!parsed.success) return fail(CATALOG_MESSAGES.notFound);
  try {
    const dependents = await listAcademicDependents(db, parsed.data.kind as AcademicEntityKind, parsed.data.id);
    return { ok: true, deletable: dependents.length === 0, dependents };
  } catch (err) {
    logCatalogError("getEntityDependentsForAdmin.parentLookup", err);
    return fail(CATALOG_MESSAGES.unavailable);
  }
}

/** Delete a catalog entity. Blocked (never destructive) when dependents exist. */
export async function deleteEntityForAdmin(db: DbClient, raw: unknown): Promise<CatalogVoid> {
  const parsed = academicEntitySchema.safeParse(raw);
  if (!parsed.success) return fieldFail(toCatalogFieldErrors(parsed.error));
  try {
    await deleteAcademicEntity(db, parsed.data.kind as AcademicEntityKind, parsed.data.id);
    return { ok: true };
  } catch (err) {
    if (err instanceof DataError) {
      // 23503: our function's "dependents exist" guard OR a raw FK RESTRICT.
      if (err.code === FOREIGN_KEY_VIOLATION) return fail(CATALOG_MESSAGES.deleteBlocked);
      if (err.code === "P0002") return fail(CATALOG_MESSAGES.deleteGone);
    }
    return fail(CATALOG_MESSAGES.deleteFailed);
  }
}

export { listModulesForAdmin, nextModuleNumber };
