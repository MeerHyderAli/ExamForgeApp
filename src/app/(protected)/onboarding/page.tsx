import type { Metadata } from "next";

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { fetchBranches, fetchSchemes } from "@/features/profile/actions";
import { requireOnboardingUser } from "@/features/profile/guards";

export const metadata: Metadata = {
  title: "Set up your academic profile",
};

export const dynamic = "force-dynamic";

/**
 * /onboarding — collects full name, scheme, branch, and semester.
 *
 * Server side: requires a session (→ /auth/login otherwise) and redirects
 * already-onboarded users to /dashboard. Schemes and branches are loaded
 * here so the first step renders with data (or a clear error) immediately;
 * semesters depend on the user's picks and are loaded on demand.
 */
export default async function OnboardingPage() {
  const { user, lookup } = await requireOnboardingUser();

  const [schemes, branches] = await Promise.all([fetchSchemes(), fetchBranches()]);

  // Prefer the name already stored on the profile; fall back to the signup
  // metadata (which is what the DB trigger copied from anyway).
  const metaName = user.user_metadata?.full_name;
  const initialFullName =
    (lookup.status === "ok" ? lookup.profile.full_name : null) ??
    (typeof metaName === "string" ? metaName : "");

  const profileWarning =
    lookup.status === "ok"
      ? undefined
      : "We couldn't load your profile right now. You can still fill in your details, but saving may fail until the service is back.";

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6 sm:py-12">
      <OnboardingWizard
        initialFullName={initialFullName}
        schemes={schemes}
        branches={branches}
        profileWarning={profileWarning}
      />
    </div>
  );
}
