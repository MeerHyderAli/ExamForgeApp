import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { AcademicInformation } from "@/components/profile/academic-information";
import { AccountActions } from "@/components/profile/account-actions";
import { PersonalInformation } from "@/components/profile/personal-information";
import { PlanStatus } from "@/components/profile/plan-status";
import { SecuritySettings } from "@/components/profile/security-settings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { getMyEntitlements, getMySubscriptionSummary } from "@/lib/entitlements";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Profile",
};

/**
 * /profile — personal info, academic info, security, account. Auth +
 * onboarding are enforced by the (app) layout; the memoised guard is reused
 * for the base profile and one joined query adds the academic labels.
 */
export default async function ProfilePage() {
  const { user, profile } = await requireOnboardedUser();
  const supabase = await createClient();
  // The onboarding guard already loaded the academics-enriched profile in a
  // single cached read; reuse it instead of issuing a second joined query.
  const withAcademics = profile;
  const [entitlements, subscription] = await Promise.all([
    getMyEntitlements(supabase),
    getMySubscriptionSummary(supabase),
  ]);
  const academicsFailed = false;

  return (
    <div className="page-container max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-page-title">Profile</h1>
        <p className="text-muted-foreground">Manage your personal and academic information.</p>
      </header>

      <PersonalInformation fullName={profile.full_name} email={user.email ?? profile.email ?? ""} />

      {academicsFailed ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Academic information unavailable</AlertTitle>
          <AlertDescription>We couldn&apos;t load your academic details right now. Please refresh to try again.</AlertDescription>
        </Alert>
      ) : (
        <AcademicInformation academic={withAcademics.academic} />
      )}

      <PlanStatus entitlements={entitlements} subscription={subscription} />
      <SecuritySettings />
      <AccountActions memberSince={formatDate(profile.created_at)} />
    </div>
  );
}
