import { z } from "zod";

import { ANSWER_MARKS, ANSWER_MODES } from "@/types";

/**
 * URL search-param contract for /answers (Phase 11E: `saved=true` is the
 * Saved tab; /saved redirects here). Every value is
 * validated before it reaches the query builder; invalid values fall back
 * to "no filter" instead of erroring (safe defaults, never a crash).
 */

export const ANSWERS_PAGE_SIZE = 10;
export const ANSWER_SEARCH_MAX = 120;

const uuidOrNone = z.uuid().optional().catch(undefined);

export const answerLibraryParamsSchema = z.object({
  q: z
    .string()
    .trim()
    .max(ANSWER_SEARCH_MAX)
    .transform((v) => v || undefined)
    .optional()
    .catch(undefined),
  subject: uuidOrNone,
  module: uuidOrNone,
  marks: z.coerce
    .number()
    .pipe(z.union([z.literal(ANSWER_MARKS[0]), z.literal(ANSWER_MARKS[1]), z.literal(ANSWER_MARKS[2])]))
    .optional()
    .catch(undefined),
  mode: z.enum(ANSWER_MODES).optional().catch(undefined),
  /** Saved tab. Only the literal "true"/"1" enables it; anything else = All. */
  saved: z
    .string()
    .transform((v) => v === "true" || v === "1")
    .pipe(z.boolean())
    .optional()
    .catch(undefined)
    .transform((v) => (v ? true : undefined)),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});

export type AnswerLibraryParams = z.infer<typeof answerLibraryParamsSchema>;

/** Raw `searchParams` → validated params (arrays collapse to first value). */
export function parseAnswerLibraryParams(raw: Record<string, string | string[] | undefined>): AnswerLibraryParams {
  const flat: Record<string, string | undefined> = {};
  for (const k of ["q", "subject", "module", "marks", "mode", "saved", "page"] as const) {
    const v = raw[k];
    flat[k] = Array.isArray(v) ? v[0] : v;
  }
  return answerLibraryParamsSchema.parse(flat);
}

/** Back to a query string (only set values), used for links/pagination. */
export function answerLibraryQuery(params: AnswerLibraryParams): string {
  const sp = new URLSearchParams();
  if (params.saved) sp.set("saved", "true");
  if (params.q) sp.set("q", params.q);
  if (params.subject) sp.set("subject", params.subject);
  if (params.module) sp.set("module", params.module);
  if (params.marks) sp.set("marks", String(params.marks));
  if (params.mode) sp.set("mode", params.mode);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Filters other than the Saved tab itself. */
export function hasActiveFilters(params: AnswerLibraryParams): boolean {
  return !!(params.q || params.subject || params.module || params.marks || params.mode);
}
