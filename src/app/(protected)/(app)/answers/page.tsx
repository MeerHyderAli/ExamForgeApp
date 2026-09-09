import type { Metadata } from "next";

import { AnswerLibrary } from "@/components/answers/answer-library";
import { AnswerTabs } from "@/components/answers/answer-tabs";
import { loadAnswerLibrary } from "@/features/answers/library";
import { parseAnswerLibraryParams } from "@/features/answers/library-schemas";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Answers",
};

/**
 * /answers — the single answer library (Phase 11E). `?saved=true` shows the
 * Saved view of the same history; all other filters compose with it.
 * Filters live in the URL (validated by Zod → safe defaults). Auth +
 * onboarding come from the (app) layout. Load failures throw to error.tsx.
 */
export default async function AnswersPage({ searchParams }: PageProps<"/answers">) {
  const { user, profile } = await requireOnboardedUser();
  const params = parseAnswerLibraryParams(await searchParams);
  const supabase = await createClient();
  const view = await loadAnswerLibrary({ user, profile, db: supabase }, params);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Answers</h1>
        <p className="text-muted-foreground">Review your generated answers and save important ones for later.</p>
      </header>
      <AnswerTabs applied={view.applied} />
      <AnswerLibrary view={view} />
    </div>
  );
}
