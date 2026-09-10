import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";

import { ExamRunner } from "@/components/quiz/exam-runner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadExamForUser } from "@/features/quiz/exam";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Exam" };
export const dynamic = "force-dynamic";

/**
 * /quiz/exam/<attemptId> — the in-progress exam. Loads the attempt (RLS +
 * owner check), never re-generates or re-charges. Completed/expired attempts
 * redirect to the result; unknown ids show a safe message.
 */
export default async function ExamPage({ params }: PageProps<"/quiz/exam/[attemptId]">) {
  const [{ user }, { attemptId }] = await Promise.all([requireOnboardedUser(), params]);
  const supabase = await createClient();
  const loaded = await loadExamForUser({ user, db: supabase }, attemptId);

  if (loaded.ok && "result" in loaded) redirect(`/quiz/result/${attemptId}`);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="sr-only">Exam in progress</h1>
      {loaded.ok ? (
        <ExamRunner key={loaded.exam.attemptId} exam={loaded.exam} />
      ) : (
        <>
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertTitle>{loaded.code === "not_found" ? "Exam not found" : "Exam unavailable"}</AlertTitle>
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
