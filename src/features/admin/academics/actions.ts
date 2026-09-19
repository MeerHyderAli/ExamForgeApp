"use server";

import { revalidatePath } from "next/cache";

import { AdminAccessDeniedError, requireAdminActor } from "@/features/admin/guards";
import {
  listBranches,
  listModulesForAdmin,
  listSchemes,
  listSemestersForAdmin,
  listSubjectsForAdmin,
} from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";
import type { Branch, Module, Scheme, Semester, Subject } from "@/types";

import {
  CATALOG_MESSAGES,
  type CatalogDependents,
  type CatalogResult,
  type CatalogVoid,
  createBranchForAdmin,
  createModuleForAdmin,
  createSchemeForAdmin,
  createSemesterForAdmin,
  createSubjectForAdmin,
  deleteEntityForAdmin,
  getEntityDependentsForAdmin,
  reorderModulesForAdmin,
  updateBranchForAdmin,
  updateModuleForAdmin,
  updateSchemeForAdmin,
  updateSemesterForAdmin,
  updateSubjectForAdmin,
} from "./core";

/**
 * Academic Catalog admin server actions (Phase 32).
 *
 * Every action independently proves an admin actor (`requireAdminActor()` —
 * the admin layout is NOT a security boundary), then hands an RLS-scoped
 * client to the framework-free core. The database's Phase 32 admin-only RLS
 * policies are the authoritative gate; these actions add the friendly UX
 * layer and cache revalidation. Nothing here returns provider/SQL errors.
 */

const DENIED = "You don't have permission to perform this action.";

function revalidateCatalog() {
  revalidatePath("/admin/academics");
  // Student-facing academic lists depend on the catalog.
  revalidatePath("/", "layout");
}

async function withAdmin<T>(run: (db: Awaited<ReturnType<typeof createClient>>) => Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    await requireAdminActor();
    const db = await createClient();
    return await run(db);
  } catch (e) {
    if (e instanceof AdminAccessDeniedError) return { ok: false, message: DENIED };
    // Academic rows carry no secrets; log the real cause (auth/session/DB) so a
    // swallowed failure is diagnosable from the server logs. UI stays generic.
    console.error("[academics] action_failed", {
      error: (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 300),
    });
    return { ok: false, message: CATALOG_MESSAGES.saveFailed };
  }
}

// -- Mutations --

export async function createSchemeAction(raw: unknown): Promise<CatalogResult<Scheme>> {
  const r = await withAdmin((db) => createSchemeForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function updateSchemeAction(raw: unknown): Promise<CatalogResult<Scheme>> {
  const r = await withAdmin((db) => updateSchemeForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

export async function createBranchAction(raw: unknown): Promise<CatalogResult<Branch>> {
  const r = await withAdmin((db) => createBranchForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function updateBranchAction(raw: unknown): Promise<CatalogResult<Branch>> {
  const r = await withAdmin((db) => updateBranchForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

export async function createSemesterAction(raw: unknown): Promise<CatalogResult<Semester>> {
  const r = await withAdmin((db) => createSemesterForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function updateSemesterAction(raw: unknown): Promise<CatalogResult<Semester>> {
  const r = await withAdmin((db) => updateSemesterForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

export async function createSubjectAction(raw: unknown): Promise<CatalogResult<Subject>> {
  const r = await withAdmin((db) => createSubjectForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function updateSubjectAction(raw: unknown): Promise<CatalogResult<Subject>> {
  const r = await withAdmin((db) => updateSubjectForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

export async function createModuleAction(raw: unknown): Promise<CatalogResult<Module>> {
  const r = await withAdmin((db) => createModuleForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function updateModuleAction(raw: unknown): Promise<CatalogResult<Module>> {
  const r = await withAdmin((db) => updateModuleForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}
export async function reorderModulesAction(raw: unknown): Promise<CatalogVoid> {
  const r = await withAdmin((db) => reorderModulesForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

// -- Delete (dependency-aware; archive remains the primary action) --

/** Live dependency counts for the delete confirm dialog (admin only). */
export async function fetchEntityDependentsAction(raw: unknown): Promise<CatalogDependents> {
  return withAdmin((db) => getEntityDependentsForAdmin(db, raw));
}

/** Delete a catalog entity. Blocked (never destructive) when dependents exist. */
export async function deleteEntityAction(raw: unknown): Promise<CatalogVoid> {
  const r = await withAdmin((db) => deleteEntityForAdmin(db, raw));
  if ("ok" in r && r.ok) revalidateCatalog();
  return r;
}

// -- Reads (for controlled cascade selectors; admin sees active + inactive) --

export type CatalogListResult<T> = { ok: true; items: T[] } | { ok: false; message: string };

async function readList<T>(run: (db: Awaited<ReturnType<typeof createClient>>) => Promise<T[]>): Promise<CatalogListResult<T>> {
  try {
    await requireAdminActor();
    const db = await createClient();
    return { ok: true, items: await run(db) };
  } catch {
    return { ok: false, message: CATALOG_MESSAGES.unavailable };
  }
}

export async function fetchSchemesAdmin(): Promise<CatalogListResult<Scheme>> {
  return readList((db) => listSchemes(db));
}
export async function fetchBranchesAdmin(): Promise<CatalogListResult<Branch>> {
  return readList((db) => listBranches(db));
}
export async function fetchSemestersAdmin(input: { schemeId: string; branchId: string }): Promise<CatalogListResult<Semester>> {
  return readList((db) => listSemestersForAdmin(db, { schemeId: String(input?.schemeId ?? ""), branchId: String(input?.branchId ?? "") }));
}
export async function fetchSubjectsAdmin(input: { semesterId: string }): Promise<CatalogListResult<Subject>> {
  return readList((db) => listSubjectsForAdmin(db, { semesterId: String(input?.semesterId ?? "") }));
}
export async function fetchModulesAdmin(input: { subjectId: string }): Promise<CatalogListResult<Module>> {
  return readList((db) => listModulesForAdmin(db, { subjectId: String(input?.subjectId ?? "") }));
}
