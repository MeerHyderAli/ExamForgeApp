import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthWeakPasswordError,
  isAuthError,
} from "@supabase/supabase-js";

/**
 * Maps Supabase auth errors to user-friendly, safe-to-display messages.
 *
 * Raw Supabase/provider errors are never shown to users — they can leak
 * internal details or be confusing. Unknown errors fall back to a generic
 * message.
 */

const GENERIC_ERROR = "Something went wrong. Please try again.";

const TOO_MANY_ATTEMPTS =
  "Too many attempts. Please wait a moment and try again.";

export function mapAuthError(error: unknown): string {
  if (error instanceof AuthSessionMissingError) {
    return "Your session is no longer valid. Please sign in again.";
  }

  if (error instanceof AuthRetryableFetchError) {
    return "We can't reach the sign-in service right now. Please try again in a moment.";
  }

  if (error instanceof AuthWeakPasswordError) {
    // GoTrue's own message is safe and specific (e.g. minimum length rules).
    return error.message || GENERIC_ERROR;
  }

  if (error instanceof AuthApiError) {
    const { message, status, code } = error;

    if (
      status === 400 &&
      (code === "invalid_credentials" ||
        /invalid login credentials/i.test(message))
    ) {
      return "Invalid email or password.";
    }

    if (
      code === "email_not_confirmed" ||
      /email not confirmed/i.test(message)
    ) {
      return "Please confirm your email address first. Check your inbox for the confirmation link.";
    }

    if (
      status === 422 ||
      code === "user_already_exists" ||
      /already registered|already exists/i.test(message)
    ) {
      return "An account with this email already exists. Try logging in instead.";
    }

    if (status === 401) {
      return "Your session is no longer valid. Please try again.";
    }

    if (status === 429 || /rate limit|too many/i.test(message)) {
      return TOO_MANY_ATTEMPTS;
    }

    if (/valid email/i.test(message)) {
      return "Enter a valid email address.";
    }
  }

  if (isAuthError(error)) {
    return GENERIC_ERROR;
  }

  return GENERIC_ERROR;
}

/** True when the error means "no valid session" (e.g. an expired reset link). */
export function isSessionMissingError(error: unknown): boolean {
  return (
    error instanceof AuthSessionMissingError ||
    (error instanceof AuthApiError && error.status === 401)
  );
}
