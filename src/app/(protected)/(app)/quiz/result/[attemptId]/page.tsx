import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";

import { ExamResultView } from "@/components/quiz/exam-result";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadExamForUser } from "@/features/quiz/exam";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Exam result" };
export const dynamic = "force-dynamic";

/**
 * /quiz/result/<attemptId> — persisted result of a completed exam attempt.
 * Reloading re-reads the stored attempt (no re-scoring writes, no new
 * attempt, no usage). An attempt still in progress goes back to the exam.
 */
export default async function ExamResultPage({ params }: PageProps<"/quiz/result/[attemptId]">) {
  const [{ user }, { attemptId }] = await Promise.all([requireOnboardedUser(), params]);
  const supabase = await createClient();
  const loaded = await loadExamForUser({ user, db: supabase }, attemptId);

  if (loaded.ok && "exam" in loaded) redirect(`/quiz/exam/${attemptId}`);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Exam result</h1>
      </header>
      {loaded.ok ? (
        <ExamResultView result={loaded.result} />
      ) : (
        <>
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertTitle>{loaded.code === "not_found" ? "Result not found" : "Result unavailable"}</AlertTitle>
            <AlertDescription>{loaded.message}</AlertDescription>
          </Alert>
          <Button asChild variant="outline">
            <Link href="/quiz?mode=exam">Back to exams</Link>
          </Button>
        </>
      )}
    </div>
  );
}
