import type { Branch, Scheme, Semester } from "./academic";
import type { Tables, TablesUpdate } from "./database";

/**
 * User profile types, mirroring the `profiles` table and related
 * academic data.
 */

/** Authorization roles (CHECK constraint `profiles_role_valid`). */
export const USER_ROLES = ["student", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** `role` is a CHECK-constrained text column; compare via `isAdminProfile`. */
export type Profile = Tables<"profiles">;

export function isAdminProfile(profile: Pick<Profile, "role">): boolean {
  return (profile.role as UserRole) === "admin";
}

/** Columns a user may change through the API (matches the column-level grant). */
export type ProfileUpdate = Pick<
  TablesUpdate<"profiles">,
  "full_name" | "scheme_id" | "branch_id" | "semester_id" | "onboarding_completed"
>;

/** Academic context joined onto a profile (scheme/branch/semester). */
export interface AcademicProfile {
  scheme: Scheme | null;
  branch: Branch | null;
  semester: Semester | null;
}

export type ProfileWithAcademics = Profile & {
  academic: AcademicProfile | null;
};

/**
 * Onboarding is complete once the student has set a full name and a
 * full academic selection (scheme, branch, semester).
 *
 * The database enforces the same rule: `onboarding_completed` can only be
 * `true` when all four fields are set.
 */
export function isProfileComplete(profile: Profile): boolean {
  return Boolean(
    profile.full_name &&
      profile.scheme_id &&
      profile.branch_id &&
      profile.semester_id
  );
}
