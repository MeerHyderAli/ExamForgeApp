import type { Metadata } from "next";
import { Suspense } from "react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { AssistantWidget } from "@/components/dashboard/assistant-widget";
import { UpgradeCta } from "@/components/entitlements/upgrade-cta";
import { ContinueCard, ContinueCardSkeleton } from "@/components/dashboard/continue-card";
import { DashboardHero, DashboardHeroSkeleton } from "@/components/dashboard/dashboard-hero";
import { MotivationCard } from "@/components/dashboard/motivation-card";
import { MySemesterCard, MySemesterCardSkeleton } from "@/components/dashboard/my-semester-card";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { RecentAnswers, RecentAnswersSkeleton } from "@/components/dashboard/recent-answers";
import { RecentQuizzes, RecentQuizzesSkeleton } from "@/components/dashboard/recent-quizzes";
import { StudyOverview, StudyOverviewSkeleton } from "@/components/dashboard/study-overview";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getExamReadiness } from "@/features/readiness/core";
import { getRecentProgressSummary } from "@/features/study-progress/core";
import { listRecentAnswers } from "@/lib/data/answers";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { getDashboardStats } from "@/lib/data/dashboard";
import { listRecentQuizzes } from "@/lib/data/quizzes";
import { resolveMyEntitlementsForRequest } from "@/lib/entitlements/request";
import { createClient } from "@/lib/supabase/server";
import type { Profile, ProfileWithAcademics } from "@/types";

export const metadata: Metadata = {
  title: "Dashboard",
};

const RECENT_LIMIT = 5;

/**
 * /dashboard — the student's home after onboarding.
 *
 * Data strategy: every widget streams behind its own <Suspense> boundary and
 * catches its own errors (`null` → graceful UI). The hero reuses the Phase 19
 * readiness loader and "Continue studying" the Phase 16 summary — no new
 * queries or calculations were added for the redesign.
 */
export default async function DashboardPage() {
  const { user, profile } = await requireOnboardedUser();
  return (
    <div className="page-container space-y-8">
      <Suspense fallback={<DashboardHeroSkeleton fullName={profile.full_name} academic={null} />}>
        <HeroSection fullName={profile.full_name} userId={user.id} profile={profile} />
      </Suspense>

      <Suspense fallback={<StudyOverviewSkeleton />}>
        <StudyOverviewSection userId={user.id} />
      </Suspense>

      <Suspense fallback={<MySemesterCardSkeleton />}>
        <MySemesterSection profile={profile} />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Suspense fallback={<ContinueCardSkeleton />}>
            <ContinueSection userId={user.id} profile={profile} />
          </Suspense>
        </div>
        <div className="lg:col-span-2">
          <AssistantWidget />
        </div>
      </div>

      <QuickActions />

      <section aria-labelledby="activity-heading" className="space-y-3">
        <h2 id="activity-heading" className="text-section-title">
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

      <MotivationCard />
      <Suspense fallback={null}>
        <DashboardMonetizationSection />
      </Suspense>
    </div>
  );
}

// --- async server sections (each isolated) ---------------------------------

async function HeroSection({ fullName, userId, profile }: { fullName: string | null; userId: string; profile: ProfileWithAcademics }) {
  // The academic labels already came from the guard's single cached profile
  // read (no extra query here); only readiness is fetched for this section.
  const readiness = await createClient()
    .then((db) => getExamReadiness({ db, user: { id: userId }, profile }, {}))
    .then((r) => (r.ok ? r.readiness : null))
    .catch(() => null);
  return <DashboardHero fullName={fullName} academic={profile.academic} readiness={readiness} />;
}

async function ContinueSection({ userId, profile }: { userId: string; profile: Profile }) {
  const summary = await createClient()
    .then((db) => getRecentProgressSummary({ db, user: { id: userId }, profile }, { limit: 1 }))
    .catch(() => null);
  return <ContinueCard item={summary?.continueStudying ?? null} />;
}

async function StudyOverviewSection({ userId }: { userId: string }) {
  const stats = await createClient()
    .then((db) => getDashboardStats(db, userId))
    .catch(() => null);
  return <StudyOverview stats={stats} />;
}

async function MySemesterSection({ profile }: { profile: ProfileWithAcademics }) {
  const subjectCount = profile.semester_id
    ? await createClient()
      .then((db) => listSubjectsWithModules(db, { semesterId: profile.semester_id! }))
      .then((subjects) => subjects.filter((subject) => subject.is_active && subject.scheme_id === profile.scheme_id && subject.branch_id === profile.branch_id).length)
      .catch(() => null)
    : null;
  return <MySemesterCard branchName={profile.academic?.branch?.name ?? null} semesterNumber={profile.academic?.semester?.number ?? null} subjectCount={subjectCount} />;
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

/** One resolver read powers both the truthful Free-user prompt and ad decision. */
async function DashboardMonetizationSection() {
  const eligibility = await resolveMyEntitlementsForRequest();
  const showUpgrade = eligibility.established && eligibility.snapshot.plan === "FREE";
  return (
    <>
      {showUpgrade ? (
        <UpgradeCta
          compact
          title="Get more from your study tools"
          description="Plus unlocks premium resources, removes daily AI and quiz-generation caps, and keeps participating study pages ad-free."
        />
      ) : null}
      <AdSlot placement="DASHBOARD" eligibility={eligibility} />
    </>
  );
}
