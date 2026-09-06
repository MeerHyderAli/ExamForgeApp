"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import { listBranches, listSchemes, listSemesters } from "@/lib/data/academic";
import { updateProfile } from "@/lib/data/profiles";
import { DataError, FOREIGN_KEY_VIOLATION } from "@/lib/data/types";
import { createClient } from "@/lib/supabase/server";
import type { Branch, Scheme, Semester } from "@/types";

import { onboardingSchema, type OnboardingFieldErrors } from "./schemas";

/**
 * Server actions for the onboarding flow.
 *
 * - Academic lists are read through the Phase 3 data layer with the
 *   caller's session (RLS-scoped, no service role).
 * - `completeOnboarding` re-validates everything server-side: Zod shape,
 *   then that the semester really belongs to the chosen scheme + branch
 *   (also enforced by the composite FK in the database), then writes ONLY
 *   the signed-in user's row. The user id is taken from the session — never
 *   from the form.
 */

const UNAVAILABLE =
  "Academic data is currently unavailable. Please try again later.";
const GENERIC_FAILURE =
  "We couldn't save your academic profile. Please try again.";

export type AcademicListResult<T> =
  | { ok: true; items: T[] }
  | { ok: false; message: string };

async function withClient<T>(
  fn: (db: Awaited<ReturnType<typeof createClient>>) => Promise<T[]>
): Promise<AcademicListResult<T>> {
  try {
    const supabase = await createClient();
    return { ok: true, items: await fn(supabase) };
  } catch {
    return { ok: false, message: UNAVAILABLE };
  }
}

export async function fetchSchemes(): Promise<AcademicListResult<Scheme>> {
  return withClient((db) => listSchemes(db));
}

export async function fetchBranches(): Promise<AcademicListResult<Branch>> {
  return withClient((db) => listBranches(db));
}

export async function fetchSemesters(input: {
  schemeId: string;
  branchId: string;
}): Promise<AcademicListResult<Semester>> {
  const parsed = onboardingSchema
    .pick({ schemeId: true, branchId: true })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: UNAVAILABLE };
  return withClient((db) => listSemesters(db, parsed.data));
}

export type OnboardingActionState =
  | { ok: false; message?: string; fieldErrors?: OnboardingFieldErrors }
  | { ok: true };

function toFieldErrors(error: z.ZodError): OnboardingFieldErrors {
  const out: OnboardingFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in out)) {
      out[key as keyof OnboardingFieldErrors] = issue.message;
    }
  }
  return out;
}

export async function completeOnboarding(
  input: unknown
): Promise<OnboardingActionState> {
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }
  const { fullName, schemeId, branchId, semesterId } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // Session expired mid-flow: send them back through login and return
    // here afterwards.
    redirect("/auth/login?next=/onboarding");
  }

  try {
    // The semester must exist for exactly this scheme + branch. Reading it
    // through RLS also proves the scheme/branch are active & visible.
    const semesters = await listSemesters(supabase, { schemeId, branchId });
    if (!semesters.some((s) => s.id === semesterId)) {
      return {
        ok: false,
        fieldErrors: {
          semesterId:
            "That semester isn't available for the selected scheme and branch.",
        },
      };
    }

    await updateProfile(supabase, user.id, {
      full_name: fullName,
      scheme_id: schemeId,
      branch_id: branchId,
      semester_id: semesterId,
      onboarding_completed: true,
    });
  } catch (error) {
    if (error instanceof DataError && error.code === FOREIGN_KEY_VIOLATION) {
      return {
        ok: false,
        message: "One of your selections is no longer valid. Please review and try again.",
      };
    }
    return { ok: false, message: GENERIC_FAILURE };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
