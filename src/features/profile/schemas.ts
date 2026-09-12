import { z } from "zod";

import { passwordSchema } from "@/features/auth/schemas";

/**
 * Zod schemas for the onboarding / academic profile form.
 *
 * Used on the server (authoritative) and on the client for per-step
 * feedback. Field names match the `profiles` columns they map to.
 */

export const fullNameSchema = z
  .string("Full name is required.")
  .trim()
  // "  Meer   Hyder Ali " → "Meer Hyder Ali"
  .transform((v) => v.replace(/\s+/g, " "))
  .pipe(z.string().min(2, "Full name must be at least 2 characters.").max(100, "Full name is too long."));

const id = (label: string) => z.uuid(`Please select a ${label}.`);

export const onboardingSchema = z.object({
  fullName: fullNameSchema,
  schemeId: id("scheme"),
  branchId: id("branch"),
  semesterId: id("semester"),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export type OnboardingFieldErrors = Partial<
  Record<keyof OnboardingInput, string>
>;

// ---------------------------------------------------------------------------
// Profile & account settings (Phase 10)
// ---------------------------------------------------------------------------


export const updateNameSchema = z.object({ fullName: fullNameSchema });
export type UpdateNameInput = z.infer<typeof updateNameSchema>;

/** Same ids as onboarding, minus the name. */
export const updateAcademicsSchema = onboardingSchema.pick({ schemeId: true, branchId: true, semesterId: true });
export type UpdateAcademicsInput = z.infer<typeof updateAcademicsSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string("Current password is required.").min(1, "Current password is required."),
    newPassword: passwordSchema,
    confirmNewPassword: z.string("Please confirm your new password."),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: "Passwords do not match.",
    path: ["confirmNewPassword"],
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: "New password must be different from your current password.",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export type SettingsFieldErrors = Partial<
  Record<"fullName" | "schemeId" | "branchId" | "semesterId" | "currentPassword" | "newPassword" | "confirmNewPassword", string>
>;
