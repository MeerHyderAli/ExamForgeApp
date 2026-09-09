"use server";

import { requireOnboardedUser } from "@/features/profile/guards";
import { getDocumentStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

import {
  getMyResource,
  getMyResourceUrl,
  listMyResources,
  listMySubjects,
  type ResourceListResult,
  type ResourceResult,
  type StudentContext,
  type StudentUrlResult,
  type SubjectListResult,
} from "./core";

export type { ResourceFilters, ResourceListResult, ResourceResult, StudentUrlResult, SubjectListResult } from "./core";

/**
 * Student Corner server actions (foundation — no page uses them yet).
 * The scope always comes from the session's onboarded profile.
 */
async function studentContext(): Promise<StudentContext> {
  const { profile } = await requireOnboardedUser();
  const db = await createClient();
  return {
    db,
    scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id },
    storage: getDocumentStorage(),
  };
}

export async function listMyResourcesAction(filters?: unknown): Promise<ResourceListResult> {
  return listMyResources(await studentContext(), filters ?? {});
}

export async function getMyResourceAction(input: { documentId: string }): Promise<ResourceResult> {
  return getMyResource(await studentContext(), input?.documentId);
}

export async function getMyResourceUrlAction(input: {
  documentId: string;
  disposition?: "inline" | "download";
}): Promise<StudentUrlResult> {
  const disposition = input?.disposition === "download" ? "download" : "inline";
  return getMyResourceUrl(await studentContext(), input?.documentId, { disposition });
}

export async function listMySubjectsAction(): Promise<SubjectListResult> {
  return listMySubjects(await studentContext());
}
