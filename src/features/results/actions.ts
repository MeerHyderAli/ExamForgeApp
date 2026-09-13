"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import {
  createResultForUser,
  deleteResultForUser,
  updateResultForUser,
  type DeleteResultMutation,
  type ResultMutation,
} from "./results";

export type { DeleteResultMutation, ResultMutation } from "./results";

function revalidateResults() {
  revalidatePath("/results");
}

/** Session identity is authoritative; the payload has no user/derived-GPA fields. */
export async function createAcademicResultAction(raw: unknown): Promise<ResultMutation> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await createResultForUser({ user, db }, raw);
  if (result.ok) revalidateResults();
  return result;
}

/** Session identity is authoritative; an expected version prevents stale overwrite. */
export async function updateAcademicResultAction(raw: unknown): Promise<ResultMutation> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await updateResultForUser({ user, db }, raw);
  if (result.ok) revalidateResults();
  return result;
}

export async function deleteAcademicResultAction(raw: unknown): Promise<DeleteResultMutation> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await deleteResultForUser({ user, db }, raw);
  if (result.ok) revalidateResults();
  return result;
}
