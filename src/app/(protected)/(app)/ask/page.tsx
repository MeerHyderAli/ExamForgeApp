import type { Metadata } from "next";

import { AskForm } from "@/components/ask/ask-form";
import { requireOnboardedUser } from "@/features/profile/guards";
import { checkAiUsage } from "@/lib/ai";
import { listSubjects } from "@/lib/data/academic";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Ask AI",
};

/**
 * /ask — the core feature. The (app) layout already enforces auth +
 * onboarding; `requireOnboardedUser()` is memoised so calling it again here
 * costs nothing and gives us the profile for the academic context.
 *
 * Subjects are loaded server-side for the first paint, scoped by RLS and
 * filtered to the user's semester (which implies scheme + branch). Modules
 * load on demand once a subject is chosen.
 */
export default async function AskPage() {
  const { user, profile } = await requireOnboardedUser();
  const supabase = await createClient();

  const [academic, subjects, usage] = await Promise.all([
    getProfileWithAcademics(supabase, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    profile.semester_id
      ? listSubjects(supabase, { semesterId: profile.semester_id })
          .then((items) => ({ items, error: null as string | null }))
          .catch(() => ({ items: [], error: "Subjects are currently unavailable. Please refresh to try again." }))
      : Promise.resolve({ items: [], error: null as string | null }),
    checkAiUsage(supabase, user.id, "answer").catch(() => null),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ask ExamForge AI</h1>
        <p className="text-muted-foreground">Generate VTU-focused exam answers or learn concepts clearly.</p>
      </header>

      <AskForm
        academic={academic}
        subjects={subjects.items.filter((s) => s.is_active)}
        subjectsError={subjects.error}
        initialUsage={usage}
        // /saved is still a Phase 9 placeholder — don't advertise it yet.
        savedPageAvailable={false}
      />
    </div>
  );
}
