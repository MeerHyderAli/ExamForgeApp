import { z } from "zod";

/**
 * Zod schemas for all authentication forms.
 *
 * These are the single source of truth for input validation. They are used
 * by the server actions (the authoritative check) and may be used by client
 * forms for immediate feedback. Form field names must match the schema keys.
 */

const EMAIL_MAX = 254;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

const email = z
  .email("Enter a valid email address.")
  .max(EMAIL_MAX, "Email address is too long.");

/** Shared password policy (signup, reset, change password). */
export const passwordSchema = z
  .string("Password is required.")
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters.`)
  .max(
    PASSWORD_MAX,
    `Password must be at most ${PASSWORD_MAX} characters.`
  );

export const signupSchema = z
  .object({
    fullName: z
      .string("Full name is required.")
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(100, "Full name is too long."),
    email,
    password: passwordSchema,
    confirmPassword: z.string("Please confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email,
  password: z.string("Password is required.").min(1, "Password is required."),
});

export const forgotPasswordSchema = z.object({
  email,
});

export const resetPasswordSchema = z
  .object({
    newPassword: passwordSchema,
    confirmNewPassword: z.string("Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Passwords do not match.",
    path: ["confirmNewPassword"],
  });

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** All fields that can carry a per-field validation error. */
export type FieldErrors = Partial<
  Record<
    "fullName" | "email" | "password" | "confirmPassword" | "newPassword" | "confirmNewPassword",
    string
  >
>;
