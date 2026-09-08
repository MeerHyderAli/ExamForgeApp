import type { z } from "zod";

import { mapAuthError } from "@/features/auth/errors";
import { listBranches, listSchemes, listSemesters } from "@/lib/data/academic";
import { updateProfile } from "@/lib/data/profiles";
import type { DbClient } from "@/lib/data/types";
import type { Profile } from "@/types";

import {
  changePasswordSchema,
  updateAcademicsSchema,
  updateNameSchema,
  type SettingsFieldErrors,
} from "./schemas";

/**
 * Profile & account settings core (Phase 10) — framework-free so it can be
 * tested against the real migrations. The caller passes the session user
 * and an RLS-scoped client; the user id never comes from the form.
 */

export const SETTINGS_MESSAGES = {
  nameFailed: "We couldn't update your name. Please try again.",
  academicsFailed: "We couldn't update your academic information. Please try again.",
  academicsUnavailable: "Academic data is currently unavailable. Please try again later.",
  passwordFailed: "Unable to update password. Please try again.",
  wrongCurrentPassword: "Incorrect current password.",
  reauthRequired: "For security, please sign out and sign in again before changing your password.",
} as const;

export type SettingsResult =
  | { ok: true; profile: Profile }
  | { ok: false; message?: string; fieldErrors?: SettingsFieldErrors };

export interface SettingsContext {
  user: { id: string; email?: string | null };
  db: DbClient;
}

function toFieldErrors(error: z.ZodError): SettingsFieldErrors {
  const out: SettingsFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in out)) out[key as keyof SettingsFieldErrors] = issue.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Name
// ---------------------------------------------------------------------------

export async function updateNameForUser(ctx: SettingsContext, raw: unknown): Promise<SettingsResult> {
  const parsed = updateNameSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    const profile = await updateProfile(ctx.db, ctx.user.id, { full_name: parsed.data.fullName });
    return { ok: true, profile };
  } catch {
    return { ok: false, message: SETTINGS_MESSAGES.nameFailed };
  }
}

// ---------------------------------------------------------------------------
// Academic information
// ---------------------------------------------------------------------------

/**
 * Same verification as onboarding: scheme + branch must be readable (RLS
 * hides inactive ones) and the semester must exist for exactly that pair.
 * The composite FK `profiles_semester_matches_scheme_branch` backs this up
 * in the database. Only the three academic columns change — answers,
 * quizzes and bookmarks are untouched.
 */
export async function updateAcademicsForUser(ctx: SettingsContext, raw: unknown): Promise<SettingsResult> {
  const parsed = updateAcademicsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  const { schemeId, branchId, semesterId } = parsed.data;

  let schemeOk: boolean, branchOk: boolean, semesterOk: boolean;
  try {
    const [schemes, branches, semesters] = await Promise.all([
      listSchemes(ctx.db),
      listBranches(ctx.db),
      listSemesters(ctx.db, { schemeId, branchId }),
    ]);
    schemeOk = schemes.some((s) => s.id === schemeId && s.is_active);
    branchOk = branches.some((b) => b.id === branchId && b.is_active);
    semesterOk = semesters.some((s) => s.id === semesterId);
  } catch {
    return { ok: false, message: SETTINGS_MESSAGES.academicsUnavailable };
  }

  const fieldErrors: SettingsFieldErrors = {};
  if (!schemeOk) fieldErrors.schemeId = "That scheme isn't available.";
  if (!branchOk) fieldErrors.branchId = "That branch isn't available.";
  if (schemeOk && branchOk && !semesterOk) {
    fieldErrors.semesterId = "That semester isn't available for the selected scheme and branch.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  try {
    const profile = await updateProfile(ctx.db, ctx.user.id, {
      scheme_id: schemeId,
      branch_id: branchId,
      semester_id: semesterId,
    });
    return { ok: true, profile };
  } catch {
    return { ok: false, message: SETTINGS_MESSAGES.academicsFailed };
  }
}

// ---------------------------------------------------------------------------
// Password
// ---------------------------------------------------------------------------

/** The two Supabase Auth calls the flow needs, injectable for tests. */
export interface PasswordAuthOps {
  /** Re-authenticate with the CURRENT password (proves possession). */
  signInWithPassword(input: { email: string; password: string }): Promise<{ error: unknown | null }>;
  /** Set the NEW password on the authenticated user. */
  updatePassword(password: string): Promise<{ error: unknown | null }>;
}

export type ChangePasswordResult = { ok: true } | { ok: false; message?: string; fieldErrors?: SettingsFieldErrors };

/**
 * 1. Zod (policy shared with signup/reset, confirmation match, must differ)
 * 2. `signInWithPassword(email, currentPassword)` — Supabase has no
 *    "verify password" endpoint; a password grant is the supported way to
 *    prove the caller knows the current password. Failure → "Incorrect
 *    current password." and the new password is never sent.
 * 3. `auth.updateUser({ password })` on the (now fresh) session.
 * No password value is logged or returned.
 */
export async function changePasswordForUser(
  ctx: { user: { email?: string | null } },
  auth: PasswordAuthOps,
  raw: unknown
): Promise<ChangePasswordResult> {
  const parsed = changePasswordSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  const email = ctx.user.email;
  if (!email) return { ok: false, message: SETTINGS_MESSAGES.passwordFailed };

  const reauth = await auth.signInWithPassword({ email, password: parsed.data.currentPassword });
  if (reauth.error) {
    return isInvalidCredentials(reauth.error)
      ? { ok: false, fieldErrors: { currentPassword: SETTINGS_MESSAGES.wrongCurrentPassword } }
      : { ok: false, message: mapAuthError(reauth.error) };
  }

  const updated = await auth.updatePassword(parsed.data.newPassword);
  if (updated.error) {
    if (isReauthRequired(updated.error)) return { ok: false, message: SETTINGS_MESSAGES.reauthRequired };
    if (isWeakPassword(updated.error)) {
      return { ok: false, fieldErrors: { newPassword: "Your new password does not meet the requirements." } };
    }
    if (isSamePassword(updated.error)) {
      return { ok: false, fieldErrors: { newPassword: "New password must be different from your current password." } };
    }
    return { ok: false, message: SETTINGS_MESSAGES.passwordFailed };
  }
  return { ok: true };
}

type AuthErr = { code?: string; status?: number; message?: string };
const asErr = (e: unknown): AuthErr => (typeof e === "object" && e !== null ? (e as AuthErr) : {});
function isInvalidCredentials(e: unknown) {
  const { code, status, message = "" } = asErr(e);
  return code === "invalid_credentials" || code === "invalid_grant" || (status === 400 && /invalid login credentials/i.test(message));
}
function isReauthRequired(e: unknown) {
  const { code, message = "" } = asErr(e);
  return code === "reauthentication_needed" || /reauthentication/i.test(message);
}
function isWeakPassword(e: unknown) {
  const { code, message = "" } = asErr(e);
  return code === "weak_password" || /weak|should be at least|password.*requirements/i.test(message);
}
function isSamePassword(e: unknown) {
  const { code, message = "" } = asErr(e);
  return code === "same_password" || /different from the old password/i.test(message);
}
