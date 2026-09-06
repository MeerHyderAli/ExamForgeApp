"use server";

import { AuthSessionMissingError } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { postAuthDestination } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { isSessionMissingError, mapAuthError } from "./errors";
import { safeRedirectPath } from "./redirects";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  type FieldErrors,
} from "./schemas";

/**
 * Server actions for all authentication flows.
 *
 * Every action: validates input with Zod (never trusting the client), talks
 * to Supabase through the shared server client, and returns a typed state.
 * Raw provider errors never reach the UI — see `mapAuthError`.
 */

export type AuthActionState =
  | { ok: false; message?: string; fieldErrors?: FieldErrors }
  | { ok: true; kind: "authenticated"; redirectTo: string }
  | { ok: true; kind: "email-confirmation"; email: string }
  | { ok: true; kind: "reset-sent" }
  | { ok: true; kind: "password-reset" };

/** State shape consumed by client forms via `useActionState` (null initially). */
export type AuthFormState = AuthActionState | null;

/**
 * Decides where a newly authenticated user should land.
 *
 * Onboarding always wins: a user who hasn't completed their academic
 * profile goes to /onboarding regardless of `next` (the app routes would
 * bounce them there anyway). Otherwise honour a validated `next`, falling
 * back to the dashboard. Only ever returns same-origin relative paths.
 */
async function resolvePostAuthRedirect(
  userId: string,
  next: FormDataEntryValue | null
): Promise<string> {
  const destination = await postAuthDestination(userId);
  if (destination === "/onboarding") return destination;
  return safeRedirectPath(typeof next === "string" ? next : undefined) ?? destination;
}

const INVALID_RESET_LINK =
  "This password reset link is invalid or has expired. Please request a new one.";

function toFieldErrors(error: z.ZodError): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in fieldErrors)) {
      fieldErrors[key as keyof FieldErrors] = issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Creates a new account. The full name is passed as user metadata; the
 * database trigger `on_auth_user_created` copies it into the new user's
 * `profiles` row (see supabase/migrations), so the app never inserts
 * profiles itself.
 *
 * Returns "email-confirmation" when the Supabase project requires email
 * confirmation (the default), or "authenticated" when a session was issued
 * immediately (email confirmation disabled).
 */
export async function signup(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
    },
  });

  if (error) {
    return { ok: false, message: mapAuthError(error) };
  }

  if (data.session && data.user) {
    // Brand-new account → the profile trigger just created an un-onboarded
    // row, so this resolves to /onboarding.
    const redirectTo = await resolvePostAuthRedirect(data.user.id, null);
    return { ok: true, kind: "authenticated", redirectTo };
  }

  return { ok: true, kind: "email-confirmation", email: parsed.data.email };
}

/** Signs the user in with email and password. */
export async function login(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return { ok: false, message: mapAuthError(error) };
  }

  const redirectTo = await resolvePostAuthRedirect(data.user.id, formData.get("next"));
  return { ok: true, kind: "authenticated", redirectTo };
}

/** Signs the user out, clears the session cookie, and returns to the landing page. */
export async function logout(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return redirect("/");
}

/**
 * Sends a password reset email.
 *
 * Always reports success regardless of whether the email exists — the UI
 * must never reveal which addresses have accounts.
 */
export async function forgotPassword(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }

  try {
    const supabase = await createClient();
    const requestHeaders = await headers();
    const host =
      requestHeaders.get("x-forwarded-host") ??
      requestHeaders.get("host") ??
      "localhost:3000";
    const proto = requestHeaders.get("x-forwarded-proto") ?? "http";

    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${proto}://${host}/auth/reset-password`,
    });
  } catch {
    // Intentionally swallowed: revealing any failure (unknown email,
    // missing mail provider, network) would leak information or confuse
    // the user. The reset was "accepted" from the user's point of view.
  }

  return { ok: true, kind: "reset-sent" };
}

/**
 * Completes a password reset. The reset link's session (established by the
 * reset-password page exchanging its one-time code) is required; invalid or
 * expired links fail with a session error and are reported as such.
 *
 * NOTE: uses `updateUser({ password })` (the current supabase-js API).
 * Recovery sessions are always fresh (< 24h), so the "secure password
 * change" nonce requirement never applies in this flow.
 */
export async function resetPassword(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (error) {
    if (
      error instanceof AuthSessionMissingError ||
      isSessionMissingError(error)
    ) {
      return { ok: false, message: INVALID_RESET_LINK };
    }
    return { ok: false, message: mapAuthError(error) };
  }

  return { ok: true, kind: "password-reset" };
}
