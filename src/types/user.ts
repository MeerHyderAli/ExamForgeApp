import type { Branch, Scheme, Semester } from "./academic";

/**
 * User profile types, mirroring the `profiles` table and related
 * academic data.
 */

export interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  scheme_id: string | null;
  branch_id: string | null;
  semester_id: string | null;
  created_at: string;
  updated_at: string;
}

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
 */
export function isProfileComplete(profile: Profile): boolean {
  return Boolean(
    profile.full_name &&
      profile.scheme_id &&
      profile.branch_id &&
      profile.semester_id
  );
}
