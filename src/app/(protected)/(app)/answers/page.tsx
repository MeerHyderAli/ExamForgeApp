import type { Metadata } from "next";

import { AnswerLibrary } from "@/components/answers/answer-library";
import { loadAnswerLibrary } from "@/features/answers/library";
import { parseAnswerLibraryParams } from "@/features/answers/library-schemas";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "My Answers",
};

/**
 * /answers — history of the caller's generated answers. Filters live in the
 * URL (validated by Zod → safe defaults). Auth + onboarding come from the
 * (app) layout; the memoised guard is reused for the profile. Load failures
 * throw to the route's error.tsx (retry).
 */
export default async function AnswersPage({ searchParams }: PageProps<"/answers">) {
  const { user, profile } = await requireOnboardedUser();
  const params = parseAnswerLibraryParams(await searchParams);
  const supabase = await createClient();
  const view = await loadAnswerLibrary({ user, profile, db: supabase }, params);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My Answers</h1>
        <p className="text-muted-foreground">Review and manage your AI-generated study answers.</p>
      </header>
      <AnswerLibrary view={view} basePath="/answers" variant="history" />
    </div>
  );
}
