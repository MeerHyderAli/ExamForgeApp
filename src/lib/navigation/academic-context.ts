/**
 * Academic navigation context (Phase 17).
 *
 * Canonical query parameters everywhere: `subject=<uuid>` and `module=<uuid>`.
 *
 * Three separate responsibilities, deliberately kept apart:
 *  - parse   : raw searchParams → well-formed ids or null (shape only)
 *  - resolve : parsed ids → ids that exist in an ALREADY-AUTHORISED subject
 *              tree (the tree comes from the session profile; a module is
 *              only kept when it belongs to the kept subject)
 *  - build   : ids from server DTOs → href with only the parameters the
 *              destination actually supports
 *
 * None of this is authorization. URL ids never reach a query on their own:
 * every route loads the student's subject tree from the profile scope first
 * and only uses ids that resolve against it. Anything else falls back
 * silently (subject → null, or module → null while keeping the subject).
 */

export interface AcademicContext {
  readonly subjectId: string | null;
  readonly moduleId: string | null;
}

export const EMPTY_ACADEMIC_CONTEXT: AcademicContext = { subjectId: null, moduleId: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ParamValue = string | string[] | undefined;
export type SearchParamsLike = Record<string, ParamValue>;

const first = (v: ParamValue) => (Array.isArray(v) ? v[0] : v);

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

/** `?subject=&module=` → well-formed ids (lower-cased) or null. A module without a subject is dropped. */
export function parseAcademicContext(params: SearchParamsLike): AcademicContext {
  const s = first(params.subject);
  const m = first(params.module);
  const subjectId = isUuid(s) ? s.toLowerCase() : null;
  const moduleId = subjectId && isUuid(m) ? m.toLowerCase() : null;
  return { subjectId, moduleId };
}

/** Minimal tree shape every authorised subject list in the app already satisfies. */
export interface SubjectTreeNode {
  readonly id: string;
  readonly modules: readonly { readonly id: string }[];
}

export interface ResolvedAcademicContext<S extends SubjectTreeNode> {
  readonly context: AcademicContext;
  readonly subject: S | null;
  readonly module: S["modules"][number] | null;
}

/**
 * Keep only ids present in the student's authorised tree. Rules:
 *  - subject not in tree → `{ null, null }`
 *  - module not in that subject → subject kept, module null
 */
export function resolveAcademicContext<S extends SubjectTreeNode>(ctx: AcademicContext, subjects: readonly S[]): ResolvedAcademicContext<S> {
  const subject = ctx.subjectId ? (subjects.find((s) => s.id === ctx.subjectId) ?? null) : null;
  if (!subject) return { context: EMPTY_ACADEMIC_CONTEXT, subject: null, module: null };
  const mod = ctx.moduleId ? (subject.modules.find((m) => m.id === ctx.moduleId) ?? null) : null;
  return { context: { subjectId: subject.id, moduleId: mod?.id ?? null }, subject, module: mod };
}

/** parse + resolve in one step for server pages that already hold the tree. */
export function academicContextFromParams<S extends SubjectTreeNode>(params: SearchParamsLike, subjects: readonly S[]): ResolvedAcademicContext<S> {
  return resolveAcademicContext(parseAcademicContext(params), subjects);
}

// ------------------------------------------------------------------ hrefs

type Ctx = Partial<AcademicContext> | null | undefined;

/**
 * `path?subject=&module=[&extra]` — a module is only written together with
 * its subject and empty/undefined values are skipped, so an href never
 * contains `undefined`, `null` or "". Building an href implies nothing about
 * authorization: the destination re-validates against the session's own tree.
 */
export function buildAcademicHref(path: string, ctx: Ctx, extra?: Record<string, string | undefined | null | false>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(extra ?? {})) if (v) p.set(k, v);
  const subjectId = ctx?.subjectId;
  const moduleId = ctx?.moduleId;
  if (typeof subjectId === "string" && subjectId) {
    p.set("subject", subjectId);
    if (typeof moduleId === "string" && moduleId) p.set("module", moduleId);
  }
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Destinations and the parameters each one validates (Phase 17 audit). */
export const CONTEXT_ROUTES = {
  examPrep: "/exam-prep", // subject, module
  quiz: "/quiz", // subject, module, mode=exam
  importantQuestions: "/important-questions", // subject, module
  answers: "/answers", // subject, module, saved=true (+ existing filters)
  studentCorner: "/student-corner", // subject, module (+ type, q)
  subjectHub: "/subjects", // dynamic /subjects/[subjectId] (+ module)
  studyPlan: "/study-plan", // subject, module
  readiness: "/readiness", // subject, module (Phase 19)
  assistant: "/assistant", // subject, module (Phase 20)
  performance: "/performance", // trend only — no academic context
  progress: "/progress", // range only — no academic context
} as const;

export const examPrepHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.examPrep, { subjectId, moduleId });
export const quizHref = (subjectId?: string | null, moduleId?: string | null, mode: "practice" | "exam" = "practice") =>
  buildAcademicHref(CONTEXT_ROUTES.quiz, { subjectId, moduleId }, { mode: mode === "exam" ? "exam" : undefined });
export const examHref = (subjectId?: string | null, moduleId?: string | null) => quizHref(subjectId, moduleId, "exam");
export const importantQuestionsHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.importantQuestions, { subjectId, moduleId });
export const answersHref = (subjectId?: string | null, moduleId?: string | null, opts?: { saved?: boolean }) =>
  buildAcademicHref(CONTEXT_ROUTES.answers, { subjectId, moduleId }, { saved: opts?.saved ? "true" : undefined });
export const studentCornerHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.studentCorner, { subjectId, moduleId });
export function subjectHubHref(subjectId?: string | null, moduleId?: string | null): string {
  if (!subjectId) return CONTEXT_ROUTES.studentCorner;
  const p = new URLSearchParams();
  if (moduleId) p.set("module", moduleId);
  const qs = p.toString();
  return qs ? `${CONTEXT_ROUTES.subjectHub}/${subjectId}?${qs}` : `${CONTEXT_ROUTES.subjectHub}/${subjectId}`;
}
export const studyPlanHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.studyPlan, { subjectId, moduleId });
export const readinessHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.readiness, { subjectId, moduleId });
export const assistantHref = (subjectId?: string | null, moduleId?: string | null) => buildAcademicHref(CONTEXT_ROUTES.assistant, { subjectId, moduleId });

export type SearchResourceType = "all" | "subject" | "note" | "pyq" | "important-question" | "answer";

/**
 * Canonical /search href. Search remains profile-scoped; these params are
 * UI state only and the destination revalidates subject/module ids against
 * the current student's authorised tree before applying them.
 */
export function searchHref(
  subjectId?: string | null,
  moduleId?: string | null,
  opts: { q?: string | null; type?: SearchResourceType | null; year?: number | string | null; session?: string | null } = {}
): string {
  return buildAcademicHref(
    "/search",
    { subjectId, moduleId },
    {
      q: opts.q?.trim() || undefined,
      type: opts.type && opts.type !== "all" ? opts.type : undefined,
      year: opts.year ? String(opts.year) : undefined,
      session: opts.session ?? undefined,
    }
  );
}
