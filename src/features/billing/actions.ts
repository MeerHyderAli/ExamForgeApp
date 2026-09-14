"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedUser } from "@/features/profile/guards";
import { getMySubscriptionSummary } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";

import {
  cancelSubscriptionForUser,
  createCheckoutForUser,
  verifyCheckoutForUser,
  type CancelSubscriptionResult,
  type CreateCheckoutResult,
  type VerifyCheckoutResult,
} from "./core";

export type { CancelSubscriptionResult, CreateCheckoutResult, VerifyCheckoutResult } from "./core";

export async function createBillingCheckoutAction(raw: unknown): Promise<CreateCheckoutResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  return createCheckoutForUser({ user, db }, raw);
}

export async function verifyBillingCheckoutAction(raw: unknown): Promise<VerifyCheckoutResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const result = await verifyCheckoutForUser({ user, db }, raw);
  if (result.ok) {
    revalidatePath("/plans");
    revalidatePath("/profile");
    revalidatePath("/student-corner");
  }
  return result;
}

export async function cancelBillingSubscriptionAction(): Promise<CancelSubscriptionResult> {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const current = await getMySubscriptionSummary(db);
  const result = await cancelSubscriptionForUser({ user, db }, current);
  if (result.ok) {
    revalidatePath("/plans");
    revalidatePath("/profile");
    revalidatePath("/student-corner");
  }
  return result;
}
