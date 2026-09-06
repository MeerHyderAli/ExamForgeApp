import { z } from "zod";

/**
 * Zod schemas for the onboarding / academic profile form.
 *
 * Used on the server (authoritative) and on the client for per-step
 * feedback. Field names match the `profiles` columns they map to.
 */

export const fullNameSchema = z
  .string("Full name is required.")
  .trim()
  .min(2, "Full name must be at least 2 characters.")
  .max(100, "Full name is too long.");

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
