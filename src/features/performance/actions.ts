"use server";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { getStudentPerformanceAnalytics, PERFORMANCE_MESSAGES, type PerformanceResult } from "./core";

export type { PerformanceResult };

/**
 * Server entry point for the analytics engine (Phase 12A). Takes NO input:
 * user id and academic scope come from the onboarded session profile, so a
 * client cannot point it at another student or another semester. Phase 12B
 * will consume this from the performance page.
 */
export async function getMyPerformanceAction(): Promise<PerformanceResult> {
  try {
    const { user, profile } = await requireOnboardedUser();
    const db = await createClient();
    return getStudentPerformanceAnalytics({ db, user: { id: user.id }, profile });
  } catch {
    return { ok: false, message: PERFORMANCE_MESSAGES.unavailable };
  }
}
