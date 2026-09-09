import { z } from "zod";

import { getSubject, listModules, listSubjects } from "@/lib/data/academic";
import {
  deleteGeneratedAnswer,
  getAnswerDetail,
  listAnswerSummaries,
  type AnswerDetail,
  type AnswerPage,
} from "@/lib/data/answers";
import type { DbClient } from "@/lib/data/types";
import type { Module, Profile, Subject } from "@/types";

import { ANSWERS_PAGE_SIZE, type AnswerLibraryParams } from "./library-schemas";

/**
 * Answer library core (Phase 9) — framework-free, RLS-scoped.
 *
 *   /answers (+ ?saved=true) → loadAnswerLibrary (one paginated query, no bodies)
 *   /answers/[id]    → loadAnswerDetail  (body + saved status)
 *   delete           → deleteAnswerForUser
 *
 * Save/unsave reuses `toggleSavedAnswer` from generate.ts (Phase 7).
 * The user id always comes from the session context, never the client.
 */

export const LIBRARY_ERROR_MESSAGES = {
  load: "We couldn't load your answers. Please try again.",
  notFound: "This answer doesn't exist or you don't have access to it.",
  save: "We couldn't update the saved status. Please try again.",
  delete: "We couldn't delete this answer. Please try again.",
} as const;

export interface LibraryContext {
  user: { id: string };
  profile: Profile;
  db: DbClient;
}

export interface AnswerLibraryView {
  page: AnswerPage;
  /** Subjects for the filter (user's semester only). */
  subjects: Subject[];
  /** Modules of the selected subject (empty when no subject selected). */
  modules: Module[];
  /** Params as applied — a module outside the selected subject is dropped. */
  applied: AnswerLibraryParams;
  /** True when the user has no answers at all (distinct from "no matches"). */
  isEmptyLibrary: boolean;
}

export async function loadAnswerLibrary(
  ctx: LibraryContext,
  params: AnswerLibraryParams,
  opts: { savedOnly?: boolean } = {}
): Promise<AnswerLibraryView> {
  const { user, profile, db } = ctx;
  // Phase 11E: the Saved tab is a URL param; `opts.savedOnly` is kept for callers/tests.
  const savedOnly = opts.savedOnly || params.saved === true;

  // Subject + module filters must belong to the user's academic context —
  // otherwise silently drop them (no error, no leak).
  const [subjects, subjectRow] = await Promise.all([
    profile.semester_id ? listSubjects(db, { semesterId: profile.semester_id }) : Promise.resolve([]),
    params.subject ? getSubject(db, params.subject) : Promise.resolve(null),
  ]);
  const subject =
    subjectRow && subjectRow.semester_id === profile.semester_id && subjects.some((s) => s.id === subjectRow.id)
      ? subjectRow
      : null;
  const modules = subject ? await listModules(db, { subjectId: subject.id }) : [];
  const moduleId = params.module && modules.some((m) => m.id === params.module) ? params.module : undefined;

  const applied: AnswerLibraryParams = {
    ...params,
    subject: subject?.id,
    module: moduleId,
    saved: savedOnly ? true : undefined,
    page: params.page ?? 1,
  };

  const page = await listAnswerSummaries(db, {
    userId: user.id,
    filters: { q: applied.q, subjectId: applied.subject, moduleId: applied.module, marks: applied.marks, mode: applied.mode },
    page: applied.page,
    pageSize: ANSWERS_PAGE_SIZE,
    savedOnly,
  });

  // "No answers yet" vs "no matches": only probe when the filtered page is empty.
  let isEmptyLibrary = false;
  if (page.total === 0) {
    const all = await listAnswerSummaries(db, { userId: user.id, page: 1, pageSize: 1, savedOnly });
    isEmptyLibrary = all.total === 0;
  }

  return { page, subjects, modules, applied, isEmptyLibrary };
}

const uuid = z.uuid();

/** Owner → detail; anyone else / unknown id → null (RLS hides both identically). */
export async function loadAnswerDetail(ctx: Pick<LibraryContext, "db">, answerId: string): Promise<AnswerDetail | null> {
  const id = uuid.safeParse(answerId);
  if (!id.success) return null;
  return getAnswerDetail(ctx.db, id.data);
}

export type DeleteAnswerResult = { ok: true } | { ok: false; message: string };

/**
 * Deletes the caller's answer. RLS makes the DELETE a no-op for anyone
 * else's row; we report that as a generic failure (no existence leak).
 */
export async function deleteAnswerForUser(ctx: Pick<LibraryContext, "db">, answerId: string): Promise<DeleteAnswerResult> {
  const id = uuid.safeParse(answerId);
  if (!id.success) return { ok: false, message: LIBRARY_ERROR_MESSAGES.delete };
  try {
    const deleted = await deleteGeneratedAnswer(ctx.db, id.data);
    return deleted ? { ok: true } : { ok: false, message: LIBRARY_ERROR_MESSAGES.delete };
  } catch {
    return { ok: false, message: LIBRARY_ERROR_MESSAGES.delete };
  }
}
