import type { Metadata } from "next";

import { QuizFlow } from "@/components/quiz/quiz-flow";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listResumableExams } from "@/features/quiz/exam";
import { checkAiUsage } from "@/lib/ai";
import { listSubjects } from "@/lib/data/academic";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Quiz",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * /quiz — Practice: configure → attempt → results on one route (client state;
 * a refresh resets an unfinished practice attempt by design).
 * Exam (Phase 15, `?mode=exam`): configure here; the attempt is persisted and
 * continues on /quiz/exam/<attemptId>. `?subject=&module=` preselects the
 * form (Exam Prep / result deep links); ids outside the user's semester are
 * ignored, never applied.
 */
export default async function QuizPage({ searchParams }: PageProps<"/quiz">) {
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const supabase = await createClient();
  const mode = first(params.mode) === "exam" ? "exam" : "practice";

  const [academic, subjects, usage, resumable] = await Promise.all([
    getProfileWithAcademics(supabase, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    profile.semester_id
      ? listSubjects(supabase, { semesterId: profile.semester_id })
          .then((items) => ({ items, error: null as string | null }))
          .catch(() => ({ items: [], error: "Subjects are currently unavailable. Please refresh to try again." }))
      : Promise.resolve({ items: [], error: null as string | null }),
    checkAiUsage(supabase, user.id, "quiz").catch(() => null),
    mode === "exam" ? listResumableExams({ user, db: supabase }) : Promise.resolve([]),
  ]);

  const activeSubjects = subjects.items.filter((s) => s.is_active);
  const subjectParam = first(params.subject);
  const moduleParam = first(params.module);
  const preselect =
    subjectParam && UUID.test(subjectParam) && activeSubjects.some((s) => s.id === subjectParam)
      ? { subjectId: subjectParam, moduleId: moduleParam && UUID.test(moduleParam) ? moduleParam : undefined }
      : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{mode === "exam" ? "Exam Simulation" : "Quiz Generator"}</h1>
        <p className="text-muted-foreground">
          {mode === "exam"
            ? "A timed, exam-style test on one module. Your progress is saved on the server until you submit."
            : "Test your understanding with AI-generated questions based on your VTU syllabus."}
        </p>
      </header>
      <QuizFlow
        academic={academic}
        subjects={activeSubjects}
        subjectsError={subjects.error}
        initialUsage={usage}
        mode={mode}
        preselect={preselect}
        resumable={resumable}
      />
    </div>
  );
}
