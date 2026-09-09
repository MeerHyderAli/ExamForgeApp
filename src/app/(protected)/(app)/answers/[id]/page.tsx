import type { Metadata } from "next";
import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { AnswerDetail } from "@/components/answers/answer-detail";
import { Button } from "@/components/ui/button";
import { loadAnswerDetail } from "@/features/answers/library";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Answer",
};

/**
 * /answers/[id] — full answer. RLS returns nothing for other users' rows,
 * so "not yours" and "doesn't exist" render the same safe message.
 */
export default async function AnswerDetailPage({ params, searchParams }: PageProps<"/answers/[id]">) {
  await requireOnboardedUser();
  const { id } = await params;
  const sp = await searchParams;
  const from = sp.from === "saved" ? "/answers?saved=true" : "/answers";
  const supabase = await createClient();
  const answer = await loadAnswerDetail({ db: supabase }, id);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      {answer ? (
        <AnswerDetail answer={answer} from={from} />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-16 text-center">
          <span className="bg-muted flex size-11 items-center justify-center rounded-full">
            <FileQuestion className="text-muted-foreground size-5" aria-hidden />
          </span>
          <h1 className="text-lg font-semibold">Answer not found</h1>
          <p className="text-muted-foreground max-w-sm text-sm">This answer doesn&apos;t exist or you don&apos;t have access to it.</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/answers">Back to my answers</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
