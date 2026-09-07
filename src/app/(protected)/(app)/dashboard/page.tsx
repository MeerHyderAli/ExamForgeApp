import type { Metadata } from "next";
import { Suspense } from "react";

import { QuickActions } from "@/components/dashboard/quick-actions";
import { RecentAnswers, RecentAnswersSkeleton } from "@/components/dashboard/recent-answers";
import { RecentQuizzes, RecentQuizzesSkeleton } from "@/components/dashboard/recent-quizzes";
import { StudyOverview, StudyOverviewSkeleton } from "@/components/dashboard/study-overview";
import { WelcomeHeader } from "@/components/dashboard/welcome-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listRecentAnswers } from "@/lib/data/answers";
import { getDashboardStats } from "@/lib/data/dashboard";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { listRecentQuizzes } from "@/lib/data/quizzes";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

const RECENT_LIMIT = 5;

/**
 * /dashboard — the student's home after onboarding.
 *
 * Data strategy:
 *  - `requireOnboardedUser()` is memoised per request, so the profile the
 *    layout already fetched is reused here (no duplicate query).
 *  - The welcome header needs academic labels → one joined query, awaited
 *    (it's the page's critical content).
 *  - Stats and the two activity lists are independent, so each streams in
 *    behind its own <Suspense> boundary with its own skeleton, and each
 *    catches its own errors (`null` → "unavailable" UI). One failing widget
 *    never takes down the page.
 */
export default async function DashboardPage() {
  const { user, profile } = await requireOnboardedUser();
  const supabase = await createClient();

  const academic = await getProfileWithAcademics(supabase, user.id)
    .then((p) => p?.academic ?? null)
    .catch(() => null);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <WelcomeHeader fullName={profile.full_name} academic={academic} />

      <QuickActions />

      <Suspense fallback={<StudyOverviewSkeleton />}>
        <StudyOverviewSection userId={user.id} />
      </Suspense>

      <section aria-labelledby="activity-heading" className="space-y-3">
        <h2 id="activity-heading" className="text-lg font-semibold tracking-tight">
          Recent activity
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Suspense fallback={<RecentAnswersSkeleton />}>
            <RecentAnswersSection userId={user.id} />
          </Suspense>
          <Suspense fallback={<RecentQuizzesSkeleton />}>
            <RecentQuizzesSection userId={user.id} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}

// --- async server sections (each isolated) ---------------------------------

async function StudyOverviewSection({ userId }: { userId: string }) {
  const stats = await createClient()
    .then((db) => getDashboardStats(db, userId))
    .catch(() => null);
  return <StudyOverview stats={stats} />;
}

async function RecentAnswersSection({ userId }: { userId: string }) {
  const answers = await createClient()
    .then((db) => listRecentAnswers(db, { userId, limit: RECENT_LIMIT }))
    .catch(() => null);
  return <RecentAnswers answers={answers} />;
}

async function RecentQuizzesSection({ userId }: { userId: string }) {
  const quizzes = await createClient()
    .then((db) => listRecentQuizzes(db, { userId, limit: RECENT_LIMIT }))
    .catch(() => null);
  return <RecentQuizzes quizzes={quizzes} />;
}
