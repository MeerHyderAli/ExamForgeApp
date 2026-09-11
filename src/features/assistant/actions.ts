"use server";

import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import { answerAssistantTurn } from "./core";
import type { AssistantResult } from "./types";

export type { AssistantResult } from "./types";

/**
 * Phase 20 — assistant server action. Identity always comes from the
 * session; the client may only send message, bounded history and
 * subject/module ids (validated against the caller's own subject tree).
 */
export async function askAssistantAction(raw: unknown): Promise<AssistantResult> {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  return answerAssistantTurn({ user: { id: user.id }, profile, db }, raw);
}
