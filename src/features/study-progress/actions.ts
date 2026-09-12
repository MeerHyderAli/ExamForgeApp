"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { completeStudyTaskForUser, STUDY_PROGRESS_MESSAGES, uncompleteStudyTaskForUser, type CompleteTaskResult } from "./core";

export type { CompleteTaskResult };

export async function completeStudyTaskAction(taskId: unknown): Promise<CompleteTaskResult> {
  try {
    const { user, profile } = await requireOnboardedUser();
    const db = await createClient();
    const r = await completeStudyTaskForUser({ db, user: { id: user.id }, profile }, taskId);
    if (r.ok) {
      revalidatePath("/study-plan");
      revalidatePath("/progress");
    }
    return r;
  } catch {
    return { ok: false, code: "unavailable", message: STUDY_PROGRESS_MESSAGES.saveFailed };
  }
}

export async function uncompleteStudyTaskAction(taskId: unknown): Promise<CompleteTaskResult> {
  try {
    const { user, profile } = await requireOnboardedUser();
    const db = await createClient();
    const r = await uncompleteStudyTaskForUser({ db, user: { id: user.id }, profile }, taskId);
    if (r.ok) {
      revalidatePath("/study-plan");
      revalidatePath("/progress");
    }
    return r;
  } catch {
    return { ok: false, code: "unavailable", message: STUDY_PROGRESS_MESSAGES.saveFailed };
  }
}
