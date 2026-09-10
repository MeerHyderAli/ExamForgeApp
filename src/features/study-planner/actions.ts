"use server";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { getMyStudyPlan, STUDY_PLAN_MESSAGES, type StudyPlanResult } from "./core";

export type { StudyPlanResult };

/** No input: user and academic scope come from the onboarded session only. */
export async function getMyStudyPlanAction(): Promise<StudyPlanResult> {
  try {
    const { user, profile } = await requireOnboardedUser();
    const db = await createClient();
    return getMyStudyPlan({ db, user: { id: user.id }, profile });
  } catch {
    return { ok: false, message: STUDY_PLAN_MESSAGES.unavailable };
  }
}
