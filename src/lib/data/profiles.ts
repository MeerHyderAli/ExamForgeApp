import "server-only";

import { cache } from "react";

import type { Profile, ProfileUpdate, ProfileWithAcademics } from "@/types";

import { DataError, type DbClient } from "./types";

/**
 * Profile data access. Rows are created by the database trigger on signup;
 * the app only ever reads and updates them. RLS restricts every query to
 * the signed-in user's own row, so `userId` is a convenience filter rather
 * than a security boundary.
 */

export async function getProfile(db: DbClient, userId: string): Promise<Profile | null> {
  const { data, error } = await db.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/**
 * Profile joined with its scheme / branch / semester rows. React's request
 * cache deduplicates repeated page/core reads of the same authenticated client
 * and user without sharing data across requests or weakening the RLS query.
 */
export const getProfileWithAcademics = cache(async function getProfileWithAcademics(
  db: DbClient,
  userId: string
): Promise<ProfileWithAcademics | null> {
  const { data, error } = await db
    .from("profiles")
    // `profiles` has TWO FK paths to `semesters` (the plain semester_id FK and
    // the composite integrity FK), so PostgREST needs the constraint hint.
    .select("*, scheme:schemes(*), branch:branches(*), semester:semesters!profiles_semester_id_fkey(*)")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  if (!data) return null;

  const { scheme, branch, semester, ...profile } = data;
  const hasAcademics = scheme !== null || branch !== null || semester !== null;
  return {
    ...profile,
    academic: hasAcademics ? { scheme, branch, semester } : null,
  };
});

/**
 * Updates the signed-in user's profile. Only the columns in `ProfileUpdate`
 * are writable (enforced by column-level grants in the database).
 */
export async function updateProfile(
  db: DbClient,
  userId: string,
  changes: ProfileUpdate
): Promise<Profile> {
  const { data, error } = await db
    .from("profiles")
    .update(changes)
    .eq("id", userId)
    .select()
    .single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}
