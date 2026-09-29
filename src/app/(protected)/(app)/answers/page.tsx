import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";

import { AnswerLibrary } from "@/components/answers/answer-library";
import { AnswerTabs } from "@/components/answers/answer-tabs";
import { Button } from "@/components/ui/button";
import { loadAnswerLibrary } from "@/features/answers/library";
import { parseAnswerLibraryParams } from "@/features/answers/library-schemas";
import { requireOnboardedUser } from "@/features/profile/guards";
import { searchHref } from "@/lib/navigation/academic-context";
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
    <div className="page-container max-w-4xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-page-title">Answers</h1>
          <p className="text-muted-foreground">Review your generated answers and save important ones for later.</p>
        </div>
        <Button asChild variant="secondary" className="w-full sm:w-auto">
          <Link href={searchHref(view.applied.subject, view.applied.module, { type: "answer" })}>
            <Search className="size-4" aria-hidden />
            Search your answers
          </Link>
        </Button>
      </header>
      <AnswerTabs applied={view.applied} />
      <AnswerLibrary view={view} />
    </div>
  );
}
