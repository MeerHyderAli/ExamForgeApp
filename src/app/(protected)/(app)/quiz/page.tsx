import type { Metadata } from "next";

import { QuizFlow } from "@/components/quiz/quiz-flow";
import { requireOnboardedUser } from "@/features/profile/guards";
import { checkAiUsage } from "@/lib/ai";
import { listSubjects } from "@/lib/data/academic";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Quiz",
};

/**
 * /quiz — configure → attempt → results on one route (client state; a
 * refresh resets an unfinished attempt by design). Auth + onboarding are
 * enforced by the (app) layout; the memoised guard is reused for the profile.
 */
export default async function QuizPage() {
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
    checkAiUsage(supabase, user.id, "quiz").catch(() => null),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Quiz Generator</h1>
        <p className="text-muted-foreground">
          Test your understanding with AI-generated questions based on your VTU syllabus.
        </p>
      </header>
      <QuizFlow
        academic={academic}
        subjects={subjects.items.filter((s) => s.is_active)}
        subjectsError={subjects.error}
        initialUsage={usage}
      />
    </div>
  );
}
