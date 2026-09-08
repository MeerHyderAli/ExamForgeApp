import type { Metadata } from "next";

import { AnswerLibrary } from "@/components/answers/answer-library";
import { loadAnswerLibrary } from "@/features/answers/library";
import { parseAnswerLibraryParams } from "@/features/answers/library-schemas";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Saved Answers",
};

/** /saved — the same library, restricted to bookmarked answers (inner join). */
export default async function SavedPage({ searchParams }: PageProps<"/saved">) {
  const { user, profile } = await requireOnboardedUser();
  const params = parseAnswerLibraryParams(await searchParams);
  const supabase = await createClient();
  const view = await loadAnswerLibrary({ user, profile, db: supabase }, params, { savedOnly: true });

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Saved Answers</h1>
        <p className="text-muted-foreground">Your bookmarked study answers.</p>
      </header>
      <AnswerLibrary view={view} basePath="/saved" variant="saved" />
    </div>
  );
}
