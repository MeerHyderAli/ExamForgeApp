import type { ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { isAdminProfile } from "@/types";

export const dynamic = "force-dynamic";

/**
 * Layout for authenticated routes that also require a completed academic
 * profile (dashboard, ask, quiz, saved, profile). Users who haven't
 * finished onboarding are sent to /onboarding. Renders the full app chrome
 * (primary nav, user menu, mobile tab bar).
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await requireOnboardedUser();

  return (
    <>
      <AppHeader email={user.email ?? profile.email ?? ""} name={profile.full_name} isAdmin={isAdminProfile(profile)} />
      {/* bottom padding keeps content clear of the mobile tab bar */}
      <main className="flex-1 pb-20 md:pb-0">{children}</main>
    </>
  );
}
