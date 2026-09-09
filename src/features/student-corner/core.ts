import "server-only";

import { z } from "zod";

import { listSubjects } from "@/lib/data/academic";
import {
  getPublishedDocumentForProfile,
  getStudentDocumentStorageKey,
  listPublishedDocumentsForProfile,
  type StudentScope,
} from "@/lib/data/student-documents";
import type { DbClient } from "@/lib/data/types";
import type { DocumentStorage } from "@/lib/storage/types";
import type { Subject } from "@/types";
import { DOCUMENT_TYPES, type StudentSafeDocument } from "@/types/document";

/**
 * Student Corner — framework-free core (Phase 11A.1 foundation).
 *
 * Every function takes a `StudentContext` that the server action builds
 * from the session (`requireOnboardedUser`) — the client never provides the
 * scope. Nothing here can see drafts, archived rows or admin-only columns
 * (the `student_documents` view does not contain them), and the storage
 * key is resolved by the database only for published, in-scope documents.
 *
 * No UI consumes this yet; `/student-corner` arrives with the full Student
 * Corner phase.
 */

export interface StudentContext {
  db: DbClient;
  /** Server-loaded, onboarded profile scope. */
  scope: StudentScope;
  storage: DocumentStorage | null;
}

export const STUDENT_MESSAGES = {
  invalid: "That request was not valid.",
  notFound: "This resource is not available.",
  unavailable: "Resources are temporarily unavailable. Please try again.",
  storageUnavailable: "Document downloads are not available right now.",
} as const;

/** Presigned links for students expire quickly: enough to open the file, not to share it. */
export const STUDENT_URL_TTL_SECONDS = 300;

export const resourceFiltersSchema = z
  .object({
    documentType: z.enum(DOCUMENT_TYPES).optional(),
    subjectId: z.string().uuid().optional(),
    moduleId: z.string().uuid().optional(),
    includeSemesterWide: z.boolean().optional(),
    limit: z.number().int().min(1).max(200).optional(),
  })
  .strict();

export type ResourceFilters = z.infer<typeof resourceFiltersSchema>;

export type ResourceListResult =
  | { ok: true; items: StudentSafeDocument[] }
  | { ok: false; message: string };

export type ResourceResult = { ok: true; item: StudentSafeDocument } | { ok: false; message: string };

export type StudentUrlResult = { ok: true; url: string } | { ok: false; message: string };

export type SubjectListResult = { ok: true; items: Subject[] } | { ok: false; message: string };

/** Published resources for the student's own scheme/branch/semester. */
export async function listMyResources(ctx: StudentContext, raw: unknown = {}): Promise<ResourceListResult> {
  const parsed = resourceFiltersSchema.safeParse(raw ?? {});
  if (!parsed.success) return { ok: false, message: STUDENT_MESSAGES.invalid };
  try {
    const items = await listPublishedDocumentsForProfile(ctx.db, ctx.scope, parsed.data);
    return { ok: true, items };
  } catch {
    return { ok: false, message: STUDENT_MESSAGES.unavailable };
  }
}

/** One published, in-scope resource (same "not found" for missing / draft / other scope). */
export async function getMyResource(ctx: StudentContext, id: unknown): Promise<ResourceResult> {
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false, message: STUDENT_MESSAGES.notFound };
  try {
    const item = await getPublishedDocumentForProfile(ctx.db, ctx.scope, parsedId.data);
    return item ? { ok: true, item } : { ok: false, message: STUDENT_MESSAGES.notFound };
  } catch {
    return { ok: false, message: STUDENT_MESSAGES.unavailable };
  }
}

/**
 * Short-lived download link. Authorization is re-established end to end:
 * the caller is authenticated + onboarded (guard), the row is visible
 * through the student view (published + own scope), and the database only
 * hands out the storage key under the very same rule. No key or permanent
 * URL ever reaches the browser.
 */
export async function getMyResourceUrl(ctx: StudentContext, id: unknown): Promise<StudentUrlResult> {
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false, message: STUDENT_MESSAGES.notFound };
  try {
    const visible = await getPublishedDocumentForProfile(ctx.db, ctx.scope, parsedId.data);
    if (!visible) return { ok: false, message: STUDENT_MESSAGES.notFound };
    const key = await getStudentDocumentStorageKey(ctx.db, parsedId.data);
    if (!key) return { ok: false, message: STUDENT_MESSAGES.notFound };
    if (!ctx.storage) return { ok: false, message: STUDENT_MESSAGES.storageUnavailable };
    const url = await ctx.storage.getDocumentUrl(key, { expiresInSeconds: STUDENT_URL_TTL_SECONDS });
    return url ? { ok: true, url } : { ok: false, message: STUDENT_MESSAGES.storageUnavailable };
  } catch {
    return { ok: false, message: STUDENT_MESSAGES.unavailable };
  }
}

/** Subjects of the student's semester (for the future subject filter). */
export async function listMySubjects(ctx: StudentContext): Promise<SubjectListResult> {
  if (!ctx.scope.semester_id) return { ok: true, items: [] };
  try {
    return { ok: true, items: await listSubjects(ctx.db, { semesterId: ctx.scope.semester_id }) };
  } catch {
    return { ok: false, message: STUDENT_MESSAGES.unavailable };
  }
}
