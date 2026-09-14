"use server";

import { revalidatePath } from "next/cache";

import { AdminAccessDeniedError, requireAdminActor } from "@/features/admin/guards";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

import {
  createSupportRequestForUser,
  updateSupportRequestForAdmin,
  type AdminSupportMutation,
  type CreateSupportMutation,
} from "./support";

export type { AdminSupportMutation, CreateSupportMutation } from "./support";

const DENIED = "You don't have permission to update support requests.";

/** Identity and current academic profile are server-authoritative. */
export async function createSupportRequestAction(raw: unknown): Promise<CreateSupportMutation> {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const result = await createSupportRequestForUser({ user, profile, db }, raw);
  if (result.ok) {
    revalidatePath("/support/requests");
    revalidatePath(`/support/requests/${result.requestId}`);
  }
  return result;
}

/** Each staff mutation independently verifies the database-backed admin role. */
export async function updateSupportRequestAction(raw: unknown): Promise<AdminSupportMutation> {
  try {
    await requireAdminActor();
    const db = await createClient();
    const result = await updateSupportRequestForAdmin({ db }, raw);
    if (result.ok) {
      revalidatePath("/admin/support");
      revalidatePath(`/admin/support/${result.requestId}`);
      revalidatePath(`/support/requests/${result.requestId}`);
    }
    return result;
  } catch (error) {
    return { ok: false, message: error instanceof AdminAccessDeniedError ? DENIED : "We couldn't update this request. Please try again." };
  }
}
