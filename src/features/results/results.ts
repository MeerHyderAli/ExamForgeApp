import {
  createAcademicResult,
  deleteAcademicResult,
  getAcademicScheme,
  updateAcademicResult,
  type AcademicResultWrite,
} from "@/lib/data/academic-results";
import { DataError, UNIQUE_VIOLATION, type DbClient } from "@/lib/data/types";

import { calculateAcademicSummary } from "./core";
import {
  createAcademicResultSchema,
  resultFieldErrors,
  deleteAcademicResultSchema,
  updateAcademicResultSchema,
  type ResultFieldErrors,
} from "./schemas";

export const RESULT_MESSAGES = {
  unavailable: "We couldn't save this result. Please try again.",
  duplicate: "A recorded result already exists for this scheme and semester. Edit that result instead.",
  missing: "This result doesn't exist, you don't have access to it, or it was changed elsewhere.",
  unsupportedScheme: "That scheme does not have an authoritative VTU GPA rule in ExamForge yet.",
  delete: "We couldn't delete this result. Please try again.",
} as const;

export type ResultMutation =
  | { ok: true; resultId: string; version: number }
  | { ok: false; message?: string; fieldErrors?: ResultFieldErrors };

export type DeleteResultMutation = { ok: true } | { ok: false; message: string };

export interface ResultsContext {
  user: { id: string };
  db: DbClient;
}

async function validatedWrite(
  db: DbClient,
  raw: unknown,
  mode: "create" | "update"
): Promise<{ ok: true; input: AcademicResultWrite & { resultId?: string; expectedVersion?: number } } | { ok: false; fieldErrors: ResultFieldErrors }> {
  const parsed = (mode === "create" ? createAcademicResultSchema : updateAcademicResultSchema).safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: resultFieldErrors(parsed.error) };

  const scheme = await getAcademicScheme(db, parsed.data.schemeId);
  if (!scheme) return { ok: false, fieldErrors: { schemeId: "Choose an available scheme." } };

  // This evaluates the same pure server-side rule used to render every
  // derived GPA. No SGPA/CGPA value from the browser exists in the write
  // contract. Special grades may be stored as facts; their typed calculation
  // state remains unavailable rather than being invented.
  const summary = calculateAcademicSummary(scheme, [
    { semesterNumber: parsed.data.semesterNumber, subjects: parsed.data.subjects },
  ]);
  if (!summary.ok && (summary.code === "INVALID_SUBJECT" || summary.code === "INVALID_SEMESTER" || summary.code === "UNSUPPORTED_SCHEME")) {
    return {
      ok: false,
      fieldErrors: summary.code === "UNSUPPORTED_SCHEME" ? { schemeId: RESULT_MESSAGES.unsupportedScheme } : { subjects: summary.message },
    };
  }

  return { ok: true, input: parsed.data };
}

/** Validates, resolves the scheme, and writes only the signed-in user's facts. */
export async function createResultForUser(ctx: ResultsContext, raw: unknown): Promise<ResultMutation> {
  let checked: Awaited<ReturnType<typeof validatedWrite>>;
  try {
    checked = await validatedWrite(ctx.db, raw, "create");
  } catch {
    return { ok: false, message: RESULT_MESSAGES.unavailable };
  }
  if (!checked.ok) return checked;

  try {
    const result = await createAcademicResult(ctx.db, checked.input);
    return { ok: true, resultId: result.id, version: result.version };
  } catch (error) {
    if (error instanceof DataError && error.code === UNIQUE_VIOLATION) {
      return { ok: false, fieldErrors: { semesterNumber: RESULT_MESSAGES.duplicate } };
    }
    return { ok: false, message: RESULT_MESSAGES.unavailable };
  }
}

/** Atomic optimistic edit; stale/cross-user ids get the same safe outcome. */
export async function updateResultForUser(ctx: ResultsContext, raw: unknown): Promise<ResultMutation> {
  let checked: Awaited<ReturnType<typeof validatedWrite>>;
  try {
    checked = await validatedWrite(ctx.db, raw, "update");
  } catch {
    return { ok: false, message: RESULT_MESSAGES.unavailable };
  }
  if (!checked.ok) return checked;

  try {
    const result = await updateAcademicResult(ctx.db, {
      ...checked.input,
      resultId: checked.input.resultId!,
      expectedVersion: checked.input.expectedVersion!,
    });
    return result ? { ok: true, resultId: result.id, version: result.version } : { ok: false, message: RESULT_MESSAGES.missing };
  } catch (error) {
    if (error instanceof DataError && error.code === UNIQUE_VIOLATION) {
      return { ok: false, fieldErrors: { semesterNumber: RESULT_MESSAGES.duplicate } };
    }
    return { ok: false, message: RESULT_MESSAGES.unavailable };
  }
}

/** Deletes a current record only when its UUID and optimistic version are valid. */
export async function deleteResultForUser(ctx: ResultsContext, raw: unknown): Promise<DeleteResultMutation> {
  const parsed = deleteAcademicResultSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: RESULT_MESSAGES.delete };
  try {
    return (await deleteAcademicResult(ctx.db, parsed.data.resultId, parsed.data.expectedVersion)) ? { ok: true } : { ok: false, message: RESULT_MESSAGES.delete };
  } catch {
    return { ok: false, message: RESULT_MESSAGES.delete };
  }
}
